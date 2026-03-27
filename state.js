/**
 * state.js — Shared application state
 */
const State = {
  elements: [],
  selectedIds: new Set(),
  currentTool: 'select',
  pageSize: 'A4',
  customW: 595.28,
  customH: 841.89,
  nextId: 1,
  varCounters: {},
  zoom: 1,
  panX: 0,
  panY: 0,
  pdfW: 595.28,
  pdfH: 841.89,
  scale: 1,
  snapEnabled: true,
  snapSize: 10,
  needsRender: true,

  // Interaction
  isDragging: false,
  isDrawing: false,
  isResizing: false,
  isTextEditing: false,
  isBoxSelecting: false,
  resizeHandle: '',
  dragStartX: 0, dragStartY: 0,
  drawStartX: 0, drawStartY: 0,
  dragOffsetX: 0, dragOffsetY: 0,
  boxSelStart: null,
  penPoints: [],
  originalEls: null,

  // Undo/Redo
  undoStack: [],
  redoStack: [],
  MAX_UNDO: 50,

  // DOM refs (set in init)
  canvas: null,
  ctx: null,
  canvasArea: null,

  HANDLE_SIZE: 7,

  getNextVarIndex(type) {
    this.varCounters[type] = (this.varCounters[type] || 0) + 1;
    return this.varCounters[type];
  },

  createElement(type, props = {}) {
    const id = this.nextId++;
    const vi = this.getNextVarIndex(type);
    const el = {
      id, type, varIndex: vi,
      x: 0, y: 0, width: 100, height: 60,
      strokeColor: '#000000', fillColor: 'transparent', strokeWidth: 1,
      fontName: 'helv', fontFamily: 'Helvetica, Arial, sans-serif',
      fontSize: 14, text: '', textAlign: 'left',
      showBorder: true, borderColor: '#000000',
      imageFileName: '', imageSrc: '', points: null,
      ...props
    };
    this.elements.push(el);
    return el;
  },

  deleteElements(ids) {
    this.elements = this.elements.filter(e => !ids.has(e.id));
    for (const id of ids) this.selectedIds.delete(id);
  },

  getSelected() {
    return this.elements.filter(e => this.selectedIds.has(e.id));
  },

  snap(val) {
    if (!this.snapEnabled) return val;
    return Math.round(val / this.snapSize) * this.snapSize;
  },

  // Deep clone elements for undo
  saveUndo() {
    this.undoStack.push(JSON.parse(JSON.stringify(this.elements.map(e => {
      const copy = {...e};
      delete copy._imgObj;
      delete copy._renderW;
      delete copy._renderH;
      delete copy._temp;
      return copy;
    }))));
    if (this.undoStack.length > this.MAX_UNDO) this.undoStack.shift();
    this.redoStack = [];
  },

  requestRender() { this.needsRender = true; },
};
