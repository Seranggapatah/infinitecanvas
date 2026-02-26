// Main Infinite Canvas Implementation

interface ViewportState {
    offsetX: number;
    offsetY: number;
    scale: number;
}

const viewport = document.getElementById('viewport') as HTMLDivElement;
const canvas = document.getElementById('canvas') as HTMLDivElement;
const addNoteBtn = document.getElementById('add-note-btn') as HTMLButtonElement;
const saveBtn = document.getElementById('save-btn') as HTMLButtonElement;
const loadFileInput = document.getElementById('load-file') as HTMLInputElement;
const themeColorPicker = document.getElementById('theme-color-picker') as HTMLInputElement;

// --- Grouping State ---
class GroupContainer {
    element: HTMLDivElement;
    children: Set<CanvasItem>;

    constructor(items: CanvasItem[]) {
        this.children = new Set(items);
        this.element = document.createElement('div');
        this.element.className = 'group-container';
        const defaultColor = '#00ffd1';
        this.element.style.borderColor = defaultColor;

        this.element.innerHTML = `
            <div class="group-header" style="background-color: rgba(0, 255, 209, 0.1); border-color: ${defaultColor};">
                <div class="group-title" contenteditable="true" spellcheck="false">New Group</div>
                <div class="header-actions">
                    <input type="color" class="color-picker" value="${defaultColor}" title="Change Color">
                    <button class="delete-btn group-ungroup-btn" aria-label="Ungroup" title="Ungroup">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>
            </div>
        `;
        canvas.appendChild(this.element);

        // Move container to back (just above grid)
        this.element.style.zIndex = '5';
        this.updateBounds();

        const header = this.element.querySelector('.group-header') as HTMLDivElement;
        const colorPicker = this.element.querySelector('.color-picker') as HTMLInputElement;
        const titleEl = this.element.querySelector('.group-title') as HTMLDivElement;
        const ungroupBtn = this.element.querySelector('.group-ungroup-btn') as HTMLButtonElement;

        colorPicker.addEventListener('input', (e) => {
            const hex = (e.target as HTMLInputElement).value;
            this.element.style.borderColor = hex;
            header.style.borderColor = hex;

            const r = parseInt(hex.slice(1, 3), 16);
            const g = parseInt(hex.slice(3, 5), 16);
            const b = parseInt(hex.slice(5, 7), 16);
            header.style.backgroundColor = `rgba(${r}, ${g}, ${b}, 0.1)`;
            titleEl.style.color = hex;
        });

        titleEl.addEventListener('mousedown', (e) => e.stopPropagation());
        colorPicker.addEventListener('mousedown', (e) => e.stopPropagation());

        ungroupBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.element.remove();
            groups.delete(this);
        });

        header.addEventListener('mousedown', (e) => {
            if (e.target === titleEl || e.target === colorPicker || (e.target as HTMLElement).closest('.delete-btn')) return;

            e.preventDefault();
            e.stopPropagation();

            const initialPositions = Array.from(this.children).map(item => ({
                item,
                startX: item.x,
                startY: item.y
            }));

            const startMouseX = e.clientX / state.scale;
            const startMouseY = e.clientY / state.scale;

            const onMove = (moveEvent: MouseEvent) => {
                const deltaX = (moveEvent.clientX / state.scale) - startMouseX;
                const deltaY = (moveEvent.clientY / state.scale) - startMouseY;

                const SNAP_GRID = 20;

                initialPositions.forEach(({ item, startX, startY }) => {
                    const rawX = startX + deltaX;
                    const rawY = startY + deltaY;
                    item.x = Math.round(rawX / SNAP_GRID) * SNAP_GRID;
                    item.y = Math.round(rawY / SNAP_GRID) * SNAP_GRID;
                    item.updatePosition();
                });
                updateLinks();
                this.updateBounds(); // update bounds while moving so container matches
            };

            const onUp = () => {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
            };

            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
        });
    }

    updateBounds() {
        if (this.children.size === 0) {
            this.element.remove();
            groups.delete(this);
            return;
        }

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        this.children.forEach(item => {
            const w = item.element.offsetWidth;
            const h = item.element.offsetHeight;
            if (item.x < minX) minX = item.x;
            if (item.y < minY) minY = item.y;
            if (item.x + w > maxX) maxX = item.x + w;
            if (item.y + h > maxY) maxY = item.y + h;
        });

        const padding = 20;
        this.element.style.left = `${minX - padding}px`;
        this.element.style.top = `${minY - padding - 30}px`; // extra for title
        this.element.style.width = `${(maxX - minX) + padding * 2}px`;
        this.element.style.height = `${(maxY - minY) + padding * 2 + 30}px`;
    }
}
const groups = new Set<GroupContainer>();


const allItems: CanvasItem[] = [];

// --- Connection Lines State ---
interface CanvasLink {
    from: CanvasItem;
    to: CanvasItem;
    element: SVGPathElement;
}
const links: CanvasLink[] = [];
let linkStartItem: CanvasItem | null = null;
const linksLayer = document.getElementById('links-layer') as unknown as SVGSVGElement;

let state: ViewportState = {
    offsetX: 0,
    offsetY: 0,
    scale: 1,
};

let isPanning = false;
let startPanX = 0;
let startPanY = 0;
let isSpaceDown = false;

// Selection State
const selectedItems = new Set<CanvasItem>();
let isLassoing = false;
let startLassoX = 0;
let startLassoY = 0;
const lassoElement = document.createElement('div');
lassoElement.className = 'lasso-selection';
lassoElement.style.display = 'none';
canvas.appendChild(lassoElement);

const selectionMenu = document.getElementById('selection-menu') as HTMLDivElement;
const groupBtn = document.getElementById('group-btn') as HTMLButtonElement;
const deleteSelectedBtn = document.getElementById('delete-selected-btn') as HTMLButtonElement;

function updateSelectionMenu() {
    if (isLassoing || isPanning) {
        selectionMenu.style.display = 'none';
        return;
    }

    if (selectedItems.size > 0) {
        selectionMenu.style.display = 'flex';
        // Position at the top center
        selectionMenu.style.left = '50%';
        selectionMenu.style.transform = 'translateX(-50%)';
    } else {
        selectionMenu.style.display = 'none';
    }
}

groupBtn.addEventListener('click', () => {
    if (selectedItems.size > 1) {
        groups.add(new GroupContainer(Array.from(selectedItems)));
        clearSelection();
    }
});

deleteSelectedBtn.addEventListener('click', () => {
    selectedItems.forEach(item => {
        const deleteBtn = item.element.querySelector('.delete-btn') as HTMLButtonElement;
        if (deleteBtn) deleteBtn.click();
    });
    clearSelection();
});



function selectItem(item: CanvasItem, keepPrevious = false) {
    if (!keepPrevious && !selectedItems.has(item)) {
        clearSelection();
    }
    selectedItems.add(item);
    item.element.classList.add('selected');
    updateSelectionMenu();
}

function deselectItem(item: CanvasItem) {
    selectedItems.delete(item);
    item.element.classList.remove('selected');
    updateSelectionMenu();
}

function clearSelection() {
    selectedItems.forEach(item => item.element.classList.remove('selected'));
    selectedItems.clear();
    updateSelectionMenu();
}

// Helpers to convert coordinates
function screenToCanvas(x: number, y: number): { x: number; y: number } {
    return {
        x: (x - state.offsetX) / state.scale,
        y: (y - state.offsetY) / state.scale,
    };
}

function updateCanvasTransform() {
    canvas.style.transform = `translate(${state.offsetX}px, ${state.offsetY}px) scale(${state.scale})`;
    updateMinimap();
}

// --- Minimap HUD logic ---
const minimapContainer = document.getElementById('minimap-container') as HTMLDivElement;
const minimapContent = document.getElementById('minimap-content') as HTMLDivElement;
const minimapViewport = document.getElementById('minimap-viewport') as HTMLDivElement;

const MINIMAP_SIZE = { w: 180, h: 120 };
let minimapScale = 1;
let minimapOffsetX = 0;
let minimapOffsetY = 0;

function updateMinimap() {
    // 1. Calculate boundaries of all items to determine minimap scale
    let minX = 0; let maxX = window.innerWidth;
    let minY = 0; let maxY = window.innerHeight;

    if (allItems.length > 0) {
        allItems.forEach(item => {
            const w = item.element.offsetWidth;
            const h = item.element.offsetHeight;
            if (item.x < minX) minX = item.x;
            if (item.y < minY) minY = item.y;
            if (item.x + w > maxX) maxX = item.x + w;
            if (item.y + h > maxY) maxY = item.y + h;
        });
    }

    // Add padding
    const padding = 500;
    minX -= padding; minY -= padding;
    maxX += padding; maxY += padding;

    const contentW = maxX - minX;
    const contentH = maxY - minY;

    // Determine scale to fit content into the minimap box
    const scaleX = MINIMAP_SIZE.w / contentW;
    const scaleY = MINIMAP_SIZE.h / contentH;
    minimapScale = Math.min(scaleX, scaleY);

    minimapOffsetX = -minX * minimapScale + (MINIMAP_SIZE.w - contentW * minimapScale) / 2;
    minimapOffsetY = -minY * minimapScale + (MINIMAP_SIZE.h - contentH * minimapScale) / 2;

    // 2. Draw items on minimap
    minimapContent.innerHTML = ''; // clear old dots
    allItems.forEach(item => {
        const dot = document.createElement('div');
        dot.className = `minimap-item ${item instanceof MediaItem ? 'media' : ''}`;

        const w = Math.max(2, item.element.offsetWidth * minimapScale);
        const h = Math.max(2, item.element.offsetHeight * minimapScale);
        const x = item.x * minimapScale + minimapOffsetX;
        const y = item.y * minimapScale + minimapOffsetY;

        dot.style.width = `${w}px`;
        dot.style.height = `${h}px`;
        dot.style.transform = `translate(${x}px, ${y}px)`;
        minimapContent.appendChild(dot);
    });

    // 3. Draw viewport indicator
    // Viewport size in canvas coordinates
    const viewW = window.innerWidth / state.scale;
    const viewH = window.innerHeight / state.scale;

    // Viewport position in canvas coordinates
    const viewX = -state.offsetX / state.scale;
    const viewY = -state.offsetY / state.scale;

    const mapX = viewX * minimapScale + minimapOffsetX;
    const mapY = viewY * minimapScale + minimapOffsetY;
    const mapW = viewW * minimapScale;
    const mapH = viewH * minimapScale;

    minimapViewport.style.width = `${mapW}px`;
    minimapViewport.style.height = `${mapH}px`;
    minimapViewport.style.transform = `translate(${mapX}px, ${mapY}px)`;
}

// Minimap interactions
let isDraggingMinimap = false;
minimapContainer.addEventListener('mousedown', (e) => {
    e.preventDefault();
    isDraggingMinimap = true;
    moveToMinimapClick(e);
});

window.addEventListener('mousemove', (e) => {
    if (isDraggingMinimap) {
        moveToMinimapClick(e);
    }
});

window.addEventListener('mouseup', () => {
    isDraggingMinimap = false;
});

function moveToMinimapClick(e: MouseEvent) {
    const rect = minimapContainer.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    // Convert minimap position back to canvas coordinates
    const targetCanvasX = (clickX - minimapOffsetX) / minimapScale;
    const targetCanvasY = (clickY - minimapOffsetY) / minimapScale;

    // Center the screen on this point
    const viewW = window.innerWidth / state.scale;
    const viewH = window.innerHeight / state.scale;

    state.offsetX = -(targetCanvasX - viewW / 2) * state.scale;
    state.offsetY = -(targetCanvasY - viewH / 2) * state.scale;

    updateCanvasTransform();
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
    } else if (e.button === 0 && e.target === viewport) {
        // Left click on empty space without spacebar -> start lasso
        e.preventDefault();
        isLassoing = true;

        if (!e.shiftKey) {
            clearSelection();
        }

        const pos = screenToCanvas(e.clientX, e.clientY);
        startLassoX = pos.x;
        startLassoY = pos.y;

        lassoElement.style.display = 'block';
        lassoElement.style.left = `${startLassoX}px`;
        lassoElement.style.top = `${startLassoY}px`;
        lassoElement.style.width = '0px';
        lassoElement.style.height = '0px';
    }
});

window.addEventListener('mousemove', (e) => {
    if (isPanning) {
        state.offsetX = e.clientX - startPanX;
        state.offsetY = e.clientY - startPanY;
        updateCanvasTransform();
    } else if (isLassoing) {
        const pos = screenToCanvas(e.clientX, e.clientY);
        const minX = Math.min(startLassoX, pos.x);
        const minY = Math.min(startLassoY, pos.y);
        const width = Math.abs(pos.x - startLassoX);
        const height = Math.abs(pos.y - startLassoY);

        lassoElement.style.left = `${minX}px`;
        lassoElement.style.top = `${minY}px`;
        lassoElement.style.width = `${width}px`;
        lassoElement.style.height = `${height}px`;

        const lassoRect = { left: minX, top: minY, right: minX + width, bottom: minY + height };

        allItems.forEach(item => {
            const itemRect = {
                left: item.x,
                top: item.y,
                right: item.x + item.element.offsetWidth,
                bottom: item.y + item.element.offsetHeight
            };

            const intersect = !(itemRect.right < lassoRect.left ||
                itemRect.left > lassoRect.right ||
                itemRect.bottom < lassoRect.top ||
                itemRect.top > lassoRect.bottom);

            if (intersect) {
                selectItem(item, true); // add to selection
            } else if (!e.shiftKey) {
                deselectItem(item);
            }
        });
    }
});

window.addEventListener('mouseup', () => {
    if (isPanning) {
        isPanning = false;
        viewport.style.cursor = '';
    }
    if (isLassoing) {
        isLassoing = false;
        lassoElement.style.display = 'none';
    }
    updateSelectionMenu();
});

viewport.addEventListener('wheel', (e) => {
    e.preventDefault();

    if (e.ctrlKey || e.metaKey) {
        // Pinch-to-zoom (Trackpad) or Ctrl+Scroll (Mouse)

        // Windows mouse wheels typically have very large deltaY values (like 100 or 120 per notch).
        // Trackpads have smaller, continuous values.
        // We use Math.exp for relative scaling so it feels smooth at any zoom level,
        // and cap the delta to avoid huge sudden jumps.
        let normalizedDelta = e.deltaY;

        // Cap the delta for mouse wheels so 1 notch = predictable zoom step
        if (normalizedDelta > 50) normalizedDelta = 50;
        if (normalizedDelta < -50) normalizedDelta = -50;

        let newScale = state.scale * Math.exp(-normalizedDelta * 0.005);

        // Limit bounds
        newScale = Math.min(Math.max(0.1, newScale), 5);

        // Zoom to pointer location
        const mouseX = e.clientX;
        const mouseY = e.clientY;

        // Calculate new offset so the point under the mouse stays in the same place
        state.offsetX = mouseX - (mouseX - state.offsetX) * (newScale / state.scale);
        state.offsetY = mouseY - (mouseY - state.offsetY) * (newScale / state.scale);
        state.scale = newScale;
    } else {
        // Smooth panning (Trackpad two-finger scroll or Mouse wheel without modifiers)
        // Adjust panning speed slightly for Windows mouse wheels
        let dx = e.deltaX;
        let dy = e.deltaY;
        if (Math.abs(dy) >= 100 && Math.abs(dx) === 0) {
            // Typical discrete mouse wheel notch, slow down the pan slightly for better control
            dy = dy * 0.5;
        }
        state.offsetX -= dx;
        state.offsetY -= dy;
    }

    updateCanvasTransform();
}, { passive: false });


// --- Connectivity Line Drawing ---
function createSvgPath() {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("stroke", "var(--accent)");
    path.setAttribute("stroke-width", "3");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke-linecap", "round");
    path.style.filter = "drop-shadow(0 0 5px var(--accent))";
    return path;
}

function updateLinks() {
    links.forEach(link => {
        // Calculate center points of from/to items
        const rectFrom = link.from.element.getBoundingClientRect();
        const rectTo = link.to.element.getBoundingClientRect();
        const canvasRect = canvas.getBoundingClientRect();

        const fromX = (rectFrom.left + rectFrom.width / 2 - canvasRect.left) / state.scale;
        const fromY = (rectFrom.top + rectFrom.height / 2 - canvasRect.top) / state.scale;
        const toX = (rectTo.left + rectTo.width / 2 - canvasRect.left) / state.scale;
        const toY = (rectTo.top + rectTo.height / 2 - canvasRect.top) / state.scale;

        // Draw a neat curvy bezier line instead of a straight one
        const dx = toX - fromX;
        const dy = toY - fromY;
        const distance = Math.sqrt(dx * dx + dy * dy);

        // Control points for the curve
        const cp1x = fromX + dx * 0.5;
        const cp1y = fromY;
        const cp2x = toX - dx * 0.5;
        const cp2y = toY;

        link.element.setAttribute("d", `M ${fromX} ${fromY} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${toX} ${toY}`);
    });
}

function removeLinksForItem(item: CanvasItem) {
    for (let i = links.length - 1; i >= 0; i--) {
        if (links[i].from === item || links[i].to === item) {
            links[i].element.remove();
            links.splice(i, 1);
        }
    }
}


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

        deleteBtn.addEventListener('click', () => {
            this.element.remove();
            deselectItem(this);
            const index = allItems.indexOf(this);
            if (index > -1) allItems.splice(index, 1);
            updateMinimap();
        });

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
        allItems.push(this);
        updateMinimap();
    }

    serialize(): any {
        const titleEl = this.element.querySelector('.item-title') as HTMLDivElement;
        const colorPicker = this.element.querySelector('.color-picker') as HTMLInputElement;
        return {
            x: this.x,
            y: this.y,
            width: this.element.offsetWidth,
            height: this.element.offsetHeight,
            title: titleEl.innerText,
            color: colorPicker.value,
        };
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

        if (!selectedItems.has(this)) {
            selectItem(this, e.shiftKey);
        }

        this.isDragging = true;

        const initialPositions = Array.from(selectedItems).map(item => ({
            item,
            startX: item.x,
            startY: item.y
        }));

        const startMouseX = e.clientX / state.scale;
        const startMouseY = e.clientY / state.scale;

        const onMove = (moveEvent: MouseEvent) => {
            const deltaX = (moveEvent.clientX / state.scale) - startMouseX;
            const deltaY = (moveEvent.clientY / state.scale) - startMouseY;

            const SNAP_GRID = 20;

            initialPositions.forEach(({ item, startX, startY }) => {
                const rawX = startX + deltaX;
                const rawY = startY + deltaY;
                item.x = Math.round(rawX / SNAP_GRID) * SNAP_GRID;
                item.y = Math.round(rawY / SNAP_GRID) * SNAP_GRID;
                item.updatePosition();
            });
            updateLinks();
            groups.forEach(g => g.updateBounds());
        };

        const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
            this.isDragging = false;
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
    }
}

class NoteItem extends CanvasItem {
    type = 'note';
    constructor(x: number, y: number, savedData?: any) {
        super(x, y, 'note-item', savedData?.title || 'Sticky Note');
        const container = this.getContentContainer();
        const textarea = document.createElement('textarea');
        textarea.className = 'note-textarea';
        textarea.placeholder = "Type something...";
        if (savedData?.content) textarea.value = savedData.content;
        container.appendChild(textarea);

        if (savedData) {
            this.element.style.width = `${savedData.width}px`;
            this.element.style.height = `${savedData.height}px`;
            const header = this.element.querySelector('.item-header') as HTMLDivElement;
            const colorPicker = this.element.querySelector('.color-picker') as HTMLInputElement;
            header.style.backgroundColor = savedData.color;
            this.element.style.borderColor = savedData.color;
            colorPicker.value = savedData.color;
        }

        // Focus automatically
        if (!savedData) setTimeout(() => textarea.focus(), 10);
    }

    serialize() {
        const data = super.serialize();
        const textarea = this.element.querySelector('textarea') as HTMLTextAreaElement;
        return {
            ...data,
            type: this.type,
            content: textarea.value
        };
    }
}

class MediaItem extends CanvasItem {
    type = 'media';
    mediaType: string = 'image';
    srcData: string = '';

    constructor(x: number, y: number, initData: { file?: File, savedData?: any }) {
        super(x, y, 'media-item', initData.savedData?.title || initData.file?.name || 'Media');
        const container = this.getContentContainer();

        const setupSize = (originalWidth: number, originalHeight: number) => {
            if (this.element.style.width && this.element.style.width !== '0px' && this.element.style.width !== '') return;
            if (!originalWidth || !originalHeight) return;
            const MIN_DIMENSION = 500;
            const MAX_DIMENSION = 800;
            let scale = 1;

            if (originalWidth < MIN_DIMENSION && originalHeight < MIN_DIMENSION) {
                scale = MIN_DIMENSION / Math.max(originalWidth, originalHeight);
            } else if (originalWidth > MAX_DIMENSION || originalHeight > MAX_DIMENSION) {
                scale = MAX_DIMENSION / Math.max(originalWidth, originalHeight);
            }

            this.element.style.width = `${originalWidth * scale}px`;
            this.element.style.height = `${originalHeight * scale}px`;
            this.element.style.maxWidth = 'none';
            this.element.style.maxHeight = 'none';
        };

        const createEl = (url: string, mType: string) => {
            if (mType === 'video') {
                const wrapper = document.createElement('div');
                wrapper.className = 'video-wrapper';

                const video = document.createElement('video');
                video.src = url;
                video.autoplay = true;
                video.loop = false; // We will handle looping manually for A/B
                video.muted = true;
                video.controls = false;
                video.onloadedmetadata = () => setupSize(video.videoWidth, video.videoHeight);
                wrapper.appendChild(video);

                const controls = document.createElement('div');
                controls.className = 'custom-video-controls';

                const playBtn = document.createElement('button');
                playBtn.className = 'ctrl-btn play-btn';
                playBtn.title = "Play/Pause";
                playBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>`;

                const progressContainer = document.createElement('div');
                progressContainer.className = 'progress-container';
                progressContainer.title = "Seek / Set A-B Loop";

                const progress = document.createElement('input');
                progress.type = 'range';
                progress.className = 'ctrl-progress';
                progress.min = '0';
                progress.max = '100';
                progress.value = '0';

                // Track indicators for A and B points
                const markerA = document.createElement('div');
                markerA.className = 'loop-marker marker-a';
                const markerB = document.createElement('div');
                markerB.className = 'loop-marker marker-b';

                progressContainer.appendChild(progress);
                progressContainer.appendChild(markerA);
                progressContainer.appendChild(markerB);

                const loopBtn = document.createElement('button');
                loopBtn.className = 'ctrl-btn loop-btn';
                loopBtn.title = "Set A/B Loop Point";
                loopBtn.innerHTML = `<span style="font-size:10px; font-weight:bold;">A/B</span>`;

                const muteBtn = document.createElement('button');
                muteBtn.className = 'ctrl-btn mute-btn';
                muteBtn.title = "Mute/Unmute";
                muteBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>`;

                controls.appendChild(playBtn);
                controls.appendChild(progressContainer);
                controls.appendChild(loopBtn);
                controls.appendChild(muteBtn);
                wrapper.appendChild(controls);
                container.appendChild(wrapper);

                // A/B Loop State
                let loopA: number | null = null;
                let loopB: number | null = null;
                playBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (video.paused) {
                        video.play();
                        playBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>`;
                    } else {
                        video.pause();
                        playBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>`;
                    }
                });

                muteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    video.muted = !video.muted;
                    if (video.muted) {
                        muteBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>`;
                    } else {
                        muteBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>`;
                    }
                });

                loopBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (!video.duration) return;

                    if (loopA === null) {
                        // Set Point A
                        loopA = video.currentTime;
                        markerA.style.display = 'block';
                        markerA.style.left = `${(loopA / video.duration) * 100}%`;
                        loopBtn.innerHTML = `<span style="font-size:10px; font-weight:bold; color:#ff3366">B</span>`;
                    } else if (loopB === null) {
                        // Set Point B
                        loopB = video.currentTime;
                        // Ensure A is always before B
                        if (loopB < loopA) {
                            const temp = loopA;
                            loopA = loopB;
                            loopB = temp;
                            markerA.style.left = `${(loopA / video.duration) * 100}%`;
                        }
                        markerB.style.display = 'block';
                        markerB.style.left = `${(loopB / video.duration) * 100}%`;
                        loopBtn.innerHTML = `<span style="font-size:10px; font-weight:bold; color:#00ffd1">X</span>`;

                        // Jump back to A and play
                        video.currentTime = loopA;
                        video.play();
                    } else {
                        // Clear A and B
                        loopA = null;
                        loopB = null;
                        markerA.style.display = 'none';
                        markerB.style.display = 'none';
                        loopBtn.innerHTML = `<span style="font-size:10px; font-weight:bold;">A/B</span>`;
                    }
                });

                video.addEventListener('timeupdate', () => {
                    if (!video.duration) return;

                    // Handle Loop logic
                    if (loopA !== null && loopB !== null) {
                        if (video.currentTime >= loopB) {
                            video.currentTime = loopA;
                        }
                    } else if (video.currentTime >= video.duration - 0.1 && loopA === null && loopB === null) {
                        // Native looping behavior if no A/B points
                        video.currentTime = 0;
                        video.play();
                    }

                    const percent = (video.currentTime / video.duration) * 100;
                    progress.value = percent.toString();
                });

                progressContainer.addEventListener('mousedown', e => e.stopPropagation());
                progressContainer.addEventListener('input', (e) => {
                    e.stopPropagation();
                    const val = parseFloat((e.target as HTMLInputElement).value);
                    video.currentTime = (val / 100) * video.duration;
                });
            } else {
                const img = document.createElement('img');
                img.src = url;
                img.draggable = false;
                img.onload = () => setupSize(img.naturalWidth, img.naturalHeight);
                container.appendChild(img);
            }
        };

        if (initData.savedData) {
            this.mediaType = initData.savedData.mediaType;
            this.srcData = initData.savedData.srcData;
            this.element.style.width = `${initData.savedData.width}px`;
            this.element.style.height = `${initData.savedData.height}px`;
            this.element.style.maxWidth = 'none';
            this.element.style.maxHeight = 'none';
            const header = this.element.querySelector('.item-header') as HTMLDivElement;
            const colorPicker = this.element.querySelector('.color-picker') as HTMLInputElement;
            header.style.backgroundColor = initData.savedData.color;
            this.element.style.borderColor = initData.savedData.color;
            colorPicker.value = initData.savedData.color;
            createEl(this.srcData, this.mediaType);
        } else if (initData.file) {
            const file = initData.file;
            this.mediaType = file.type.startsWith('video/') ? 'video' : 'image';

            const reader = new FileReader();
            reader.onload = (e) => {
                this.srcData = e.target?.result as string;
                createEl(this.srcData, this.mediaType);
            };
            reader.readAsDataURL(file);
        }
    }

    serialize() {
        const data = super.serialize();
        return {
            ...data,
            type: this.type,
            mediaType: this.mediaType,
            srcData: this.srcData
        };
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

themeColorPicker.addEventListener('input', (e) => {
    const color = (e.target as HTMLInputElement).value;
    document.documentElement.style.setProperty('--accent', color);
    document.documentElement.style.setProperty('--ui-border', color);
    document.documentElement.style.setProperty('--item-border', color);

    // Update rgb components for transparent layers
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    document.documentElement.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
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
            new MediaItem(canvasPos.x + (i * 40), canvasPos.y + (i * 40), { file });
        }
    }
});

// Initialize canvas
updateCanvasTransform();

// --- Save and Load Features ---

saveBtn.addEventListener('click', () => {
    const data = {
        state: state,
        items: allItems.map(item => item.serialize())
    };
    const jsonStr = JSON.stringify(data);
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `canvas_save_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
});

loadFileInput.addEventListener('change', (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
        try {
            const data = JSON.parse(ev.target?.result as string);

            // Clear current canvas
            [...allItems].forEach(item => {
                item.element.remove();
            });
            allItems.length = 0;

            // Load state
            if (data.state) {
                state.offsetX = data.state.offsetX || 0;
                state.offsetY = data.state.offsetY || 0;
                state.scale = data.state.scale || 1;
                updateCanvasTransform();
            }

            // Load items
            if (data.items) {
                data.items.forEach((itemData: any) => {
                    if (itemData.type === 'note') {
                        new NoteItem(itemData.x, itemData.y, itemData);
                    } else if (itemData.type === 'media') {
                        new MediaItem(itemData.x, itemData.y, { savedData: itemData });
                    }
                });
            }
        } catch (err) {
            alert('Error loading file. Make sure it is a valid canvas JSON save.');
            console.error(err);
        }
    };
    reader.readAsText(file);

    // Reset input so the same file can be loaded again if needed
    loadFileInput.value = '';
});
