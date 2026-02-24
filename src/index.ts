// Main Infinite Canvas Implementation

interface ViewportState {
    offsetX: number;
    offsetY: number;
    scale: number;
}

const viewport = document.getElementById('viewport') as HTMLDivElement;
const canvas = document.getElementById('canvas') as HTMLDivElement;
const addNoteBtn = document.getElementById('add-note-btn') as HTMLButtonElement;

let state: ViewportState = {
    offsetX: 0,
    offsetY: 0,
    scale: 1,
};

let isPanning = false;
let startPanX = 0;
let startPanY = 0;
let isSpaceDown = false;

// Helpers to convert coordinates
function screenToCanvas(x: number, y: number): { x: number; y: number } {
    return {
        x: (x - state.offsetX) / state.scale,
        y: (y - state.offsetY) / state.scale,
    };
}

function updateCanvasTransform() {
    canvas.style.transform = `translate(${state.offsetX}px, ${state.offsetY}px) scale(${state.scale})`;
}

// --- Panning & Zooming ---

window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !isSpaceDown && e.target === document.body) {
        isSpaceDown = true;
        viewport.classList.add('is-panning');
    }
    if (e.code === 'KeyN' && e.target === document.body) {
        addNoteToCenter();
    }
});

window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
        isSpaceDown = false;
        viewport.classList.remove('is-panning');
        isPanning = false;
    }
});

viewport.addEventListener('mousedown', (e) => {
    // Middle click (1) or Left click (0) + Space
    if (e.button === 1 || (e.button === 0 && isSpaceDown)) {
        e.preventDefault();
        isPanning = true;
        startPanX = e.clientX - state.offsetX;
        startPanY = e.clientY - state.offsetY;
        viewport.style.cursor = 'grabbing';
    }
});

window.addEventListener('mousemove', (e) => {
    if (isPanning) {
        state.offsetX = e.clientX - startPanX;
        state.offsetY = e.clientY - startPanY;
        updateCanvasTransform();
    }
});

window.addEventListener('mouseup', () => {
    if (isPanning) {
        isPanning = false;
        viewport.style.cursor = '';
    }
});

viewport.addEventListener('wheel', (e) => {
    e.preventDefault();

    if (e.ctrlKey || e.metaKey) {
        // Pinch-to-zoom (Trackpad) or Ctrl+Scroll (Mouse)
        // Adjust zoom intensity to be smoother for trackpads
        const zoomIntensity = 0.01;
        let newScale = state.scale - (e.deltaY * zoomIntensity);

        // Limit bounds
        newScale = Math.min(Math.max(.1, newScale), 5);

        // Zoom to pointer
        const mouseX = e.clientX;
        const mouseY = e.clientY;

        // calculate new offset
        state.offsetX = mouseX - (mouseX - state.offsetX) * (newScale / state.scale);
        state.offsetY = mouseY - (mouseY - state.offsetY) * (newScale / state.scale);
        state.scale = newScale;
    } else {
        // Smooth panning (Trackpad two-finger scroll or Mouse wheel without modifiers)
        state.offsetX -= e.deltaX;
        state.offsetY -= e.deltaY;
    }

    updateCanvasTransform();
}, { passive: false });


// --- Elements Management ---

let highestZIndex = 10;

class CanvasItem {
    element: HTMLDivElement;
    x: number = 0;
    y: number = 0;
    private isDragging = false;
    private dragStartX = 0;
    private dragStartY = 0;

    constructor(initialX: number, initialY: number, className: string, title: string = '') {
        this.x = initialX;
        this.y = initialY;

        this.element = document.createElement('div');
        this.element.className = `canvas-item ${className}`;
        this.element.style.zIndex = `${highestZIndex++}`;

        const popColors = ['#ff5e5e', '#ffb020', '#14f195', '#00ffd1', '#b142fe', '#f86ebf', '#5e6ad2'];
        const defaultColor = popColors[Math.floor(Math.random() * popColors.length)];
        this.element.style.borderColor = defaultColor;
        this.element.style.borderWidth = '2px';

        // Setup Header
        const header = document.createElement('div');
        header.className = 'item-header';
        header.style.backgroundColor = defaultColor;
        header.innerHTML = `
      <div class="item-title" contenteditable="true" spellcheck="false">${title}</div>
      <div class="header-actions">
        <input type="color" class="color-picker" value="${defaultColor}" title="Change Color">
        <button class="delete-btn" aria-label="Delete">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>
      </div>
    `;
        this.element.appendChild(header);

        // Setup Content Container
        const content = document.createElement('div');
        content.className = 'item-content';
        this.element.appendChild(content);

        // Setup Resize Handle
        const resizeHandle = document.createElement('div');
        resizeHandle.className = 'resize-handle';
        this.element.appendChild(resizeHandle);

        // Events
        const deleteBtn = header.querySelector('.delete-btn') as HTMLButtonElement;
        const colorPicker = header.querySelector('.color-picker') as HTMLInputElement;
        const titleEl = header.querySelector('.item-title') as HTMLDivElement;

        colorPicker.addEventListener('input', (e) => {
            const newColor = (e.target as HTMLInputElement).value;
            header.style.backgroundColor = newColor;
            this.element.style.borderColor = newColor;
            colorPicker.setAttribute('value', newColor);
        });

        // Prevent dragging when typing title, color picker etc
        titleEl.addEventListener('mousedown', (e) => e.stopPropagation());
        colorPicker.addEventListener('mousedown', (e) => e.stopPropagation());

        let startWidth = 0;
        let startHeight = 0;
        let startResizeX = 0;
        let startResizeY = 0;

        resizeHandle.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation(); // prevent dragging

            this.element.style.zIndex = `${highestZIndex++}`;
            startResizeX = e.clientX;
            startResizeY = e.clientY;
            startWidth = this.element.offsetWidth;
            startHeight = this.element.offsetHeight;

            // Allow scaling beyond initial css max-width rules
            this.element.style.maxWidth = 'none';
            this.element.style.maxHeight = 'none';

            const onMove = (moveEvent: MouseEvent) => {
                const diffX = (moveEvent.clientX - startResizeX) / state.scale;
                const diffY = (moveEvent.clientY - startResizeY) / state.scale;
                this.element.style.width = `${Math.max(50, startWidth + diffX)}px`;
                this.element.style.height = `${Math.max(50, startHeight + diffY)}px`;
            };

            const onUp = () => {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
            };

            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
        });

        deleteBtn.addEventListener('click', () => this.element.remove());

        // Elevate and drag on click anywhere
        this.element.addEventListener('mousedown', (e) => {
            this.element.style.zIndex = `${highestZIndex++}`;
            const target = e.target as HTMLElement;
            const isInteractive = target.tagName === 'BUTTON' || target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.closest('.delete-btn') || target.closest('.resize-handle') || target.tagName === 'VIDEO';
            if (!isInteractive) {
                this.onDragStart(e);
            }
        });

        this.updatePosition();
        canvas.appendChild(this.element);
    }

    getContentContainer() {
        return this.element.querySelector('.item-content') as HTMLDivElement;
    }

    updatePosition() {
        this.element.style.transform = `translate(${this.x}px, ${this.y}px)`;
    }

    onDragStart(e: MouseEvent) {
        e.preventDefault();
        e.stopPropagation();
        this.isDragging = true;

        // Calculate click offset relative to the current position based on mouse position
        // We must divide by the scale so mouse movement feels 1:1 with canvas movement
        this.dragStartX = e.clientX / state.scale - this.x;
        this.dragStartY = e.clientY / state.scale - this.y;

        const onMove = (moveEvent: MouseEvent) => {
            const rawX = moveEvent.clientX / state.scale - this.dragStartX;
            const rawY = moveEvent.clientY / state.scale - this.dragStartY;

            // Snap to 20px increments
            const SNAP_GRID = 20;
            this.x = Math.round(rawX / SNAP_GRID) * SNAP_GRID;
            this.y = Math.round(rawY / SNAP_GRID) * SNAP_GRID;

            this.updatePosition();
        };

        const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
    }
}

class NoteItem extends CanvasItem {
    constructor(x: number, y: number) {
        super(x, y, 'note-item', 'Sticky Note');
        const container = this.getContentContainer();
        const textarea = document.createElement('textarea');
        textarea.className = 'note-textarea';
        textarea.placeholder = "Type something...";
        container.appendChild(textarea);

        // Focus automatically
        setTimeout(() => textarea.focus(), 10);
    }
}

class MediaItem extends CanvasItem {
    constructor(x: number, y: number, file: File) {
        super(x, y, 'media-item', file.name);
        const container = this.getContentContainer();
        const url = URL.createObjectURL(file);

        const setupSize = (originalWidth: number, originalHeight: number) => {
            if (!originalWidth || !originalHeight) return;

            const MIN_DIMENSION = 500;
            const MAX_DIMENSION = 800;

            let scale = 1;

            if (originalWidth < MIN_DIMENSION && originalHeight < MIN_DIMENSION) {
                // Scale up small images so the largest dimension becomes at least MIN_DIMENSION
                scale = MIN_DIMENSION / Math.max(originalWidth, originalHeight);
            } else if (originalWidth > MAX_DIMENSION || originalHeight > MAX_DIMENSION) {
                // Scale down oversized media
                scale = MAX_DIMENSION / Math.max(originalWidth, originalHeight);
            }

            const finalWidth = originalWidth * scale;
            const finalHeight = originalHeight * scale;

            this.element.style.width = `${finalWidth}px`;
            this.element.style.height = `${finalHeight}px`;

            // Allow scaling beyond initial css max-width rules
            this.element.style.maxWidth = 'none';
            this.element.style.maxHeight = 'none';
        };

        if (file.type.startsWith('video/')) {
            const video = document.createElement('video');
            video.src = url;
            video.autoplay = true;
            video.loop = true;
            video.muted = true; // allow autoplay
            video.controls = true; // show controls just in case
            video.onloadedmetadata = () => {
                setupSize(video.videoWidth, video.videoHeight);
            };
            container.appendChild(video);
        } else {
            const img = document.createElement('img');
            img.src = url;
            img.draggable = false;
            img.onload = () => {
                setupSize(img.naturalWidth, img.naturalHeight);
            };
            container.appendChild(img);
        }
    }
}

// --- UI Actions ---

function addNoteToCenter() {
    const centerX = window.innerWidth / 2;
    const centerY = window.innerHeight / 2;
    const canvasPos = screenToCanvas(centerX, centerY);
    new NoteItem(canvasPos.x - 120, canvasPos.y - 100);
}

addNoteBtn.addEventListener('click', (e) => {
    e.preventDefault();
    addNoteToCenter();
});

// --- Drag and Drop File Handlers ---

window.addEventListener('dragover', (e) => {
    e.preventDefault();
    document.body.classList.add('drag-over');
});

window.addEventListener('dragleave', (e) => {
    e.preventDefault();
    if (e.clientX === 0 && e.clientY === 0) {
        document.body.classList.remove('drag-over');
    }
});

window.addEventListener('drop', (e) => {
    e.preventDefault();
    document.body.classList.remove('drag-over');

    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;

    // Find canvas position from dropped screen coordinates
    const dropX = e.clientX;
    const dropY = e.clientY;
    const canvasPos = screenToCanvas(dropX, dropY);

    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.type.startsWith('image/') || file.type.startsWith('video/')) {
            // Offset multiple dropped items slightly
            new MediaItem(canvasPos.x + (i * 40), canvasPos.y + (i * 40), file);
        }
    }
});

// Initialize canvas
updateCanvasTransform();
