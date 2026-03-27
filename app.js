/**
 * app.js — PDF Drawer Main Application (v2)
 * Orchestrates canvas interaction, tools, panels, undo/redo, multi-select, code sync.
 */
const App = (() => {
  // --- Init ---
  function init() {
    State.canvas = document.getElementById('mainCanvas');
    State.ctx = State.canvas.getContext('2d');
    State.canvasArea = document.querySelector('.canvas-area');
    setupCanvasSize();
    setupEventListeners();
    setupToolbar();
    setupPageSizeSelect();
    setupCodeEditor();
    updateCodePanel();
    Renderer.startLoop();
  }

  function setupCanvasSize() {
    const ps = CodeGen.PAGE_SIZES[State.pageSize];
    if (ps) { State.pdfW = ps.w; State.pdfH = ps.h; }
    else if (State.pageSize === 'Custom') { State.pdfW = State.customW; State.pdfH = State.customH; }

    const area = State.canvasArea;
    const areaW = area.clientWidth, areaH = area.clientHeight;
    const margin = 40;
    const scaleX = (areaW - margin*2) / State.pdfW;
    const scaleY = (areaH - margin*2) / State.pdfH;
    State.scale = Math.min(scaleX, scaleY) * State.zoom;

    const dpr = window.devicePixelRatio || 1;
    State.canvas.width = areaW * dpr;
    State.canvas.height = areaH * dpr;
    State.canvas.style.width = areaW + 'px';
    State.canvas.style.height = areaH + 'px';
    State.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    State.panX = (areaW - State.pdfW * State.scale) / 2;
    State.panY = (areaH - State.pdfH * State.scale) / 2;
    State.requestRender();
  }

  // --- Mouse helpers ---
  function mouseToCanvas(e) {
    const rect = State.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    return { sx, sy, px: (sx - State.panX) / State.scale, py: (sy - State.panY) / State.scale };
  }

  function hitTest(mx, my) {
    for (let i = State.elements.length - 1; i >= 0; i--) {
      const el = State.elements[i];
      const b = Renderer.getElementBounds(el);
      if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) return el;
    }
    return null;
  }

  function hitTestHandle(mx, my) {
    if (State.selectedIds.size !== 1) return null;
    const id = [...State.selectedIds][0];
    const el = State.elements.find(e => e.id === id);
    if (!el) return null;
    const b = Renderer.getElementBounds(el);
    const handles = Renderer.getHandlePositions(
      State.panX + b.x * State.scale, State.panY + b.y * State.scale,
      b.w * State.scale, b.h * State.scale
    );
    const pmx = State.panX + mx * State.scale;
    const pmy = State.panY + my * State.scale;
    for (const [name, pos] of Object.entries(handles)) {
      if (Math.abs(pos.x - pmx) < State.HANDLE_SIZE && Math.abs(pos.y - pmy) < State.HANDLE_SIZE) return name;
    }
    return null;
  }

  // ========== EVENT LISTENERS ==========
  function setupEventListeners() {
    const c = State.canvas;
    c.addEventListener('mousedown', onMouseDown);
    c.addEventListener('mousemove', onMouseMove);
    c.addEventListener('mouseup', onMouseUp);
    c.addEventListener('dblclick', onDblClick);
    c.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', () => { setupCanvasSize(); });
    window.addEventListener('keydown', onKeyDown);

    // Bottom panel resize handle
    const rh = document.querySelector('.resize-handle-h');
    if (rh) {
      rh.addEventListener('mousedown', (e) => {
        const startY = e.clientY;
        const startH = document.querySelector('.bottom-panel').offsetHeight;
        const onM = (e2) => {
          document.querySelector('.bottom-panel').style.height = Math.max(100, Math.min(500, startH - (e2.clientY - startY))) + 'px';
          setupCanvasSize();
        };
        const onU = () => { document.removeEventListener('mousemove', onM); document.removeEventListener('mouseup', onU); };
        document.addEventListener('mousemove', onM);
        document.addEventListener('mouseup', onU);
        e.preventDefault();
      });
    }

    // Snap toggle
    document.getElementById('snapToggle').addEventListener('change', (e) => {
      State.snapEnabled = e.target.checked;
      State.requestRender();
    });
  }

  // ========== MOUSE DOWN ==========
  function onMouseDown(e) {
    if (State.isTextEditing) return;
    const { px, py } = mouseToCanvas(e);
    const tool = State.currentTool;

    if (tool === 'select') {
      const handle = hitTestHandle(px, py);
      if (handle && State.selectedIds.size === 1) {
        State.isResizing = true;
        State.resizeHandle = handle;
        const el = State.elements.find(e => e.id === [...State.selectedIds][0]);
        State.originalEls = { ...el };
        State.dragStartX = px; State.dragStartY = py;
        State.saveUndo();
        return;
      }
      const hit = hitTest(px, py);
      if (hit) {
        if (e.ctrlKey || e.metaKey) {
          // Toggle selection
          if (State.selectedIds.has(hit.id)) State.selectedIds.delete(hit.id);
          else State.selectedIds.add(hit.id);
        } else if (!State.selectedIds.has(hit.id)) {
          State.selectedIds = new Set([hit.id]);
        }
        State.isDragging = true;
        State.dragOffsetX = px - hit.x;
        State.dragOffsetY = py - hit.y;
        // Store offsets for all selected for group drag
        State._dragOffsets = {};
        for (const id of State.selectedIds) {
          const el = State.elements.find(e => e.id === id);
          if (el) State._dragOffsets[id] = { dx: px - el.x, dy: py - el.y };
        }
        State.saveUndo();
        updatePropertiesPanel(); updateElementList(); State.requestRender();
      } else {
        if (!e.ctrlKey && !e.metaKey) State.selectedIds = new Set();
        // Start box select
        State.isBoxSelecting = true;
        State.boxSelStart = { x: px, y: py, cx: px, cy: py };
        updatePropertiesPanel(); updateElementList(); State.requestRender();
      }
    } else if (tool === 'eraser') {
      const hit = hitTest(px, py);
      if (hit) { State.saveUndo(); deleteElement(hit.id); }
    } else if (tool === 'text') {
      e.preventDefault(); e.stopPropagation();
      showTextInput(px, py, 'text');
    } else if (tool === 'textbox') {
      State.isDrawing = true; State.drawStartX = px; State.drawStartY = py; State.saveUndo();
    } else if (tool === 'image') {
      openImagePicker(px, py);
    } else if (tool === 'pen') {
      State.isDrawing = true; State.penPoints = [{ x: px, y: py }]; State.saveUndo();
    } else {
      State.isDrawing = true; State.drawStartX = px; State.drawStartY = py; State.saveUndo();
    }
  }

  // ========== MOUSE MOVE ==========
  function onMouseMove(e) {
    const { px, py } = mouseToCanvas(e);

    if (State.isDragging && State.selectedIds.size > 0) {
      for (const id of State.selectedIds) {
        const el = State.elements.find(e => e.id === id);
        const off = State._dragOffsets[id];
        if (el && off) { el.x = State.snap(px - off.dx); el.y = State.snap(py - off.dy); }
      }
      updateCodePanel(); State.requestRender();
    } else if (State.isResizing && State.selectedIds.size === 1) {
      const el = State.elements.find(e => e.id === [...State.selectedIds][0]);
      if (el && State.originalEls) {
        applyResize(el, State.resizeHandle, px - State.dragStartX, py - State.dragStartY);
        updateCodePanel(); State.requestRender();
      }
    } else if (State.isBoxSelecting && State.boxSelStart) {
      State.boxSelStart.cx = px; State.boxSelStart.cy = py;
      State.requestRender();
    } else if (State.isDrawing) {
      const tool = State.currentTool;
      if (tool === 'pen') {
        State.penPoints.push({ x: px, y: py });
        const last = State.elements[State.elements.length - 1];
        if (last && last._temp) last.points = [...State.penPoints];
        else { const el = State.createElement('pen', { points: [...State.penPoints], _temp: true, x:px, y:py, width:0, height:0 }); State.selectedIds = new Set([el.id]); }
        State.requestRender();
      } else {
        const sx = State.drawStartX, sy = State.drawStartY;
        const x = Math.min(sx, px), y = Math.min(sy, py);
        const w = Math.abs(px - sx), h = Math.abs(py - sy);
        const last = State.elements[State.elements.length - 1];
        const isLine = tool === 'line' || tool === 'arrow';
        if (last && last._temp) {
          if (isLine) { last.x = sx; last.y = sy; last.width = px-sx; last.height = py-sy; }
          else { last.x = x; last.y = y; last.width = w; last.height = h; }
        } else {
          const props = isLine ? { x:sx, y:sy, width:px-sx, height:py-sy, _temp:true } : { x, y, width:w, height:h, _temp:true };
          const type = tool === 'textbox' ? 'textbox' : tool;
          const el = State.createElement(type, props);
          State.selectedIds = new Set([el.id]);
        }
        State.requestRender();
      }
    } else if (State.currentTool === 'select') {
      const handle = hitTestHandle(px, py);
      if (handle) {
        const c = {nw:'nw-resize',n:'n-resize',ne:'ne-resize',e:'e-resize',se:'se-resize',s:'s-resize',sw:'sw-resize',w:'w-resize'};
        State.canvas.style.cursor = c[handle] || 'default';
      } else {
        State.canvas.style.cursor = hitTest(px, py) ? 'move' : 'default';
      }
    }
  }

  // ========== MOUSE UP ==========
  function onMouseUp(e) {
    if (State.isBoxSelecting && State.boxSelStart) {
      const bs = State.boxSelStart;
      const minX = Math.min(bs.x, bs.cx), minY = Math.min(bs.y, bs.cy);
      const maxX = Math.max(bs.x, bs.cx), maxY = Math.max(bs.y, bs.cy);
      if (maxX - minX > 3 || maxY - minY > 3) {
        for (const el of State.elements) {
          const b = Renderer.getElementBounds(el);
          if (b.x >= minX && b.y >= minY && b.x + b.w <= maxX && b.y + b.h <= maxY) {
            State.selectedIds.add(el.id);
          }
        }
      }
      State.isBoxSelecting = false; State.boxSelStart = null;
      updatePropertiesPanel(); updateElementList(); State.requestRender();
    }
    if (State.isDrawing) {
      const last = State.elements[State.elements.length - 1];
      if (last && last._temp) {
        delete last._temp;
        if (State.currentTool === 'pen') {
          last.points = [...State.penPoints];
          let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
          for (const p of last.points) { minX=Math.min(minX,p.x); minY=Math.min(minY,p.y); maxX=Math.max(maxX,p.x); maxY=Math.max(maxY,p.y); }
          last.x=minX; last.y=minY; last.width=maxX-minX; last.height=maxY-minY;
        }
        if (State.currentTool === 'textbox') showTextInput(last.x, last.y, 'textbox', last);
        State.selectedIds = new Set([last.id]);
        updateCodePanel(); updatePropertiesPanel(); updateElementList();
      }
      State.penPoints = [];
      // Auto-switch to select (except eraser)
      if (State.currentTool !== 'eraser' && State.currentTool !== 'pen') {
        setTool('select');
      }
    }
    State.isDragging = false;
    State.isDrawing = false;
    State.isResizing = false;
    State.originalEls = null;
    if (State.currentTool === 'select') updatePropertiesPanel();
  }

  function applyResize(el, handle, dx, dy) {
    const o = State.originalEls;

    // Special handling for lines and arrows to preserve their start/end points
    if (el.type === 'line' || el.type === 'arrow') {
      const startX = o.x, startY = o.y;
      const endX = o.x + o.width, endY = o.y + o.height;
      const xMin = Math.min(startX, endX), xMax = Math.max(startX, endX);
      const yMin = Math.min(startY, endY), yMax = Math.max(startY, endY);
      
      const isStartLeft = startX === xMin;
      const isStartTop = startY === yMin;

      let newMinX = xMin, newMaxX = xMax, newMinY = yMin, newMaxY = yMax;

      switch(handle) {
        case 'se': newMaxX += dx; newMaxY += dy; break;
        case 'nw': newMinX += dx; newMinY += dy; break;
        case 'ne': newMaxX += dx; newMinY += dy; break;
        case 'sw': newMinX += dx; newMaxY += dy; break;
        case 'e': newMaxX += dx; break;
        case 'w': newMinX += dx; break;
        case 's': newMaxY += dy; break;
        case 'n': newMinY += dy; break;
      }

      const finalStartX = isStartLeft ? newMinX : newMaxX;
      const finalStartY = isStartTop ? newMinY : newMaxY;
      const finalEndX = isStartLeft ? newMaxX : newMinX;
      const finalEndY = isStartTop ? newMaxY : newMinY;

      el.x = finalStartX;
      el.y = finalStartY;
      el.width = finalEndX - finalStartX;
      el.height = finalEndY - finalStartY;
      return;
    }

    // Default handling for other elements
    switch(handle) {
      case 'se': el.width=Math.max(10,o.width+dx); el.height=Math.max(10,o.height+dy); break;
      case 'e': el.width=Math.max(10,o.width+dx); break;
      case 's': el.height=Math.max(10,o.height+dy); break;
      case 'nw': el.x=o.x+dx; el.y=o.y+dy; el.width=Math.max(10,o.width-dx); el.height=Math.max(10,o.height-dy); break;
      case 'n': el.y=o.y+dy; el.height=Math.max(10,o.height-dy); break;
      case 'ne': el.y=o.y+dy; el.width=Math.max(10,o.width+dx); el.height=Math.max(10,o.height-dy); break;
      case 'sw': el.x=o.x+dx; el.width=Math.max(10,o.width-dx); el.height=Math.max(10,o.height+dy); break;
      case 'w': el.x=o.x+dx; el.width=Math.max(10,o.width-dx); break;
    }
  }

  function onDblClick(e) {
    if (State.currentTool !== 'select') return;
    const { px, py } = mouseToCanvas(e);
    const hit = hitTest(px, py);
    if (hit && (hit.type === 'text' || hit.type === 'textbox')) showTextInput(hit.x, hit.y, hit.type, hit);
  }

  // ========== WHEEL (Zoom + Pan) ==========
  function onWheel(e) {
    e.preventDefault();
    if (e.ctrlKey) {
      // Zoom
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      State.zoom = Math.max(0.2, Math.min(5, State.zoom * delta));
      setupCanvasSize();
    } else if (e.shiftKey) {
      // Horizontal pan
      State.panX -= e.deltaY;
      State.requestRender();
    } else {
      // Vertical pan
      State.panY -= e.deltaY;
      State.requestRender();
    }
    document.querySelector('.zoom-indicator').textContent = Math.round(State.zoom * 100) + '%';
  }

  // ========== KEYBOARD ==========
  function onKeyDown(e) {
    if (State.isTextEditing) return;
    const tag = document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if ((e.key === 'Delete' || e.key === 'Backspace') && State.selectedIds.size > 0) {
      State.saveUndo();
      const ids = new Set(State.selectedIds);
      State.deleteElements(ids);
      updateCodePanel(); updateElementList(); updatePropertiesPanel(); State.requestRender();
      e.preventDefault(); return;
    }
    if (e.ctrlKey && e.key === 'z') { undo(); e.preventDefault(); return; }
    if (e.ctrlKey && e.key === 'y') { redo(); e.preventDefault(); return; }
    if (e.ctrlKey && e.key === 'a') {
      State.selectedIds = new Set(State.elements.map(e => e.id));
      updatePropertiesPanel(); updateElementList(); State.requestRender();
      e.preventDefault(); return;
    }

    const shortcuts = { v:'select',r:'rect',d:'diamond',c:'circle',a:'arrow',l:'line',p:'pen',t:'text',b:'textbox',i:'image',e:'eraser' };
    if (shortcuts[e.key]) setTool(shortcuts[e.key]);
  }

  // ========== TEXT INPUT ==========
  function showTextInput(pdfX, pdfY, type, existingEl = null) {
    State.isTextEditing = true;
    const overlay = document.querySelector('.text-input-overlay');
    const textarea = overlay.querySelector('textarea');
    const sx = State.panX + pdfX * State.scale;
    const sy = State.panY + pdfY * State.scale;
    overlay.style.left = sx + 'px'; overlay.style.top = sy + 'px'; overlay.style.display = 'block';
    if (existingEl && existingEl.type === 'textbox') {
      textarea.style.width = Math.max(120, existingEl.width * State.scale) + 'px';
      textarea.style.height = Math.max(40, existingEl.height * State.scale) + 'px';
    } else { textarea.style.width = '220px'; textarea.style.height = '32px'; }
    const newTa = textarea.cloneNode(true);
    textarea.parentNode.replaceChild(newTa, textarea);
    newTa.value = existingEl ? (existingEl.text || '') : '';
    newTa.addEventListener('mousedown', (e) => e.stopPropagation());
    setTimeout(() => { newTa.focus(); newTa.select(); }, 50);

    let done = false;
    const commit = () => {
      if (done) return; done = true;
      State.isTextEditing = false;
      overlay.style.display = 'none';
      const text = newTa.value.trim();
      if (!text) { if (existingEl && !existingEl.text) deleteElement(existingEl.id); return; }
      if (!existingEl) State.saveUndo();
      if (existingEl) existingEl.text = text;
      else { const el = State.createElement('text', { x:pdfX, y:pdfY, text, width:80, height:20 }); State.selectedIds = new Set([el.id]); }
      updateCodePanel(); updatePropertiesPanel(); updateElementList(); State.requestRender();
      setTool('select');
    };
    newTa.addEventListener('blur', () => setTimeout(commit, 100));
    newTa.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey && type === 'text') { e.preventDefault(); commit(); }
      if (e.key === 'Escape') { done = true; State.isTextEditing = false; overlay.style.display = 'none'; }
    });
  }

  // ========== IMAGE PICKER ==========
  function openImagePicker(px, py) {
    const input = document.getElementById('imageInput');
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      State.saveUndo();
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          let w = img.width, h = img.height;
          if (w > 200) { h = h*200/w; w = 200; }
          if (h > 200) { w = w*200/h; h = 200; }
          const el = State.createElement('image', { x:px, y:py, width:w, height:h, imageSrc:ev.target.result, imageFileName:file.name, _imgObj:img });
          State.selectedIds = new Set([el.id]);
          updateCodePanel(); updatePropertiesPanel(); updateElementList(); State.requestRender();
          setTool('select');
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
      input.value = '';
    };
    input.click();
  }

  // ========== UNDO / REDO ==========
  function undo() {
    if (State.undoStack.length === 0) return;
    State.redoStack.push(JSON.parse(JSON.stringify(State.elements.map(e => { const c={...e}; delete c._imgObj; delete c._renderW; delete c._renderH; return c; }))));
    State.elements = State.undoStack.pop();
    // Restore image objects
    for (const el of State.elements) {
      if (el.type === 'image' && el.imageSrc) {
        const img = new Image(); img.src = el.imageSrc; el._imgObj = img;
      }
    }
    State.selectedIds = new Set();
    updateCodePanel(); updatePropertiesPanel(); updateElementList(); State.requestRender();
    showToast(I18n.get('msg_undo'));
  }

  function redo() {
    if (State.redoStack.length === 0) return;
    State.undoStack.push(JSON.parse(JSON.stringify(State.elements.map(e => { const c={...e}; delete c._imgObj; delete c._renderW; delete c._renderH; return c; }))));
    State.elements = State.redoStack.pop();
    for (const el of State.elements) {
      if (el.type === 'image' && el.imageSrc) { const img = new Image(); img.src = el.imageSrc; el._imgObj = img; }
    }
    State.selectedIds = new Set();
    updateCodePanel(); updatePropertiesPanel(); updateElementList(); State.requestRender();
    showToast(I18n.get('msg_redo'));
  }

  // ========== TOOLBAR ==========
  function setupToolbar() {
    document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
      btn.addEventListener('click', () => setTool(btn.dataset.tool));
    });
    setTool('select');
  }

  function setTool(tool) {
    State.currentTool = tool;
    document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => btn.classList.toggle('active', btn.dataset.tool === tool));
    State.canvasArea.className = 'canvas-area tool-' + tool;
  }

  // ========== PAGE SIZE ==========
  function setupPageSizeSelect() {
    const sel = document.getElementById('pageSizeSelect');
    const csi = document.getElementById('customSizeInputs');
    sel.addEventListener('change', () => {
      State.pageSize = sel.value;
      csi.style.display = sel.value === 'Custom' ? 'flex' : 'none';
      if (sel.value !== 'Custom') { setupCanvasSize(); updateCodePanel(); }
    });
  }

  function applyCustomSize() {
    State.customW = parseFloat(document.getElementById('customW').value) || 595;
    State.customH = parseFloat(document.getElementById('customH').value) || 842;
    State.pageSize = 'Custom';
    setupCanvasSize(); updateCodePanel();
  }

  // ========== CODE PANEL ==========
  function updateCodePanel() {
    const code = CodeGen.generate(State.elements.filter(e => !e._temp), State.pageSize, State.scale, 'output.pdf', State.customW, State.customH);
    const pre = document.getElementById('codeOutput');
    const editor = document.getElementById('codeEditor');
    if (pre && pre.style.display !== 'none') pre.innerHTML = CodeGen.highlightPython(code);
    if (editor && editor.style.display !== 'none') { if (document.activeElement !== editor) editor.value = code; }
  }

  function setupCodeEditor() {
    const toggle = document.getElementById('codeEditToggle');
    const pre = document.getElementById('codeOutput');
    const editor = document.getElementById('codeEditor');
    toggle.addEventListener('change', () => {
      if (toggle.checked) {
        pre.style.display = 'none'; editor.style.display = 'block';
        editor.value = CodeGen.generate(State.elements.filter(e => !e._temp), State.pageSize, State.scale, 'output.pdf', State.customW, State.customH);
      } else { pre.style.display = 'block'; editor.style.display = 'none'; updateCodePanel(); }
    });
    // Code → Canvas sync: parse on Ctrl+Enter
    editor.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.key === 'Enter') {
        e.preventDefault();
        parseCodeToCanvas(editor.value);
      }
    });
  }

  // ========== CODE → CANVAS PARSER ==========
  function parseCodeToCanvas(code) {
    try {
      State.saveUndo();
      const newElements = CodeGen.parse(code);
      if (newElements && newElements.length > 0) {
        // Reindex
        State.elements = [];
        State.varCounters = {};
        State.nextId = 1;
        for (const ne of newElements) {
          State.createElement(ne.type, ne);
        }
        State.selectedIds = new Set();
        updatePropertiesPanel(); updateElementList(); State.requestRender();
        showToast(`${newElements.length} ${I18n.get('msg_parsed')}`);
      }
    } catch (err) {
      showToast(I18n.get('msg_parse_err') + err.message);
    }
  }

  // ========== PROPERTIES PANEL ==========
  function updatePropertiesPanel() {
    const panel = document.getElementById('propsContent');
    const layerBtns = document.getElementById('layerButtons');
    if (!panel) return;

    if (State.selectedIds.size === 0) {
      panel.innerHTML = `<p style="color:var(--text-dim);font-size:12px;padding:12px;">${I18n.get('props_empty')}</p>`;
      if (layerBtns) layerBtns.style.display = 'none';
      return;
    }
    if (layerBtns) layerBtns.style.display = 'inline';

    if (State.selectedIds.size > 1) {
      panel.innerHTML = `<div class="panel-section"><div class="panel-header">${State.selectedIds.size} ${I18n.get('prop_multi_sel')}</div><p style="color:var(--text-dim);font-size:11px;">${I18n.get('prop_multi_desc')}</p></div>`;
      return;
    }

    const id = [...State.selectedIds][0];
    const el = State.elements.find(e => e.id === id);
    if (!el) { panel.innerHTML = ''; return; }
    const vn = CodeGen.varName(el);
    let html = `<div class="panel-section"><div class="panel-header">${el.type.toUpperCase()} — ${vn}</div>`;
    html += `<div class="prop-row"><span class="prop-label">X</span><input type="number" class="prop-input prop-input-sm" data-prop="x" value="${Math.round(el.x)}" step="1"><span class="prop-label">Y</span><input type="number" class="prop-input prop-input-sm" data-prop="y" value="${Math.round(el.y)}" step="1"></div>`;
    if (el.type !== 'text' && el.type !== 'pen') {
      html += `<div class="prop-row"><span class="prop-label">W</span><input type="number" class="prop-input prop-input-sm" data-prop="width" value="${Math.round(el.width)}" step="1"><span class="prop-label">H</span><input type="number" class="prop-input prop-input-sm" data-prop="height" value="${Math.round(el.height)}" step="1"></div>`;
    }
    html += `<div class="prop-row"><span class="prop-label">${I18n.get('prop_stroke')}</span><input type="color" class="prop-color" data-prop="strokeColor" value="${el.strokeColor||'#000000'}"><input type="number" class="prop-input prop-input-sm" data-prop="strokeWidth" value="${el.strokeWidth||1}" min="0" max="20" step="0.5"></div>`;
    if (['rect','circle','diamond','textbox'].includes(el.type)) {
      html += `<div class="prop-row"><span class="prop-label">${I18n.get('prop_fill')}</span><input type="color" class="prop-color" data-prop="fillColor" value="${el.fillColor&&el.fillColor!=='transparent'?el.fillColor:'#ffffff'}"><label style="font-size:11px;color:var(--text-secondary);display:flex;align-items:center;gap:4px;"><input type="checkbox" data-prop="hasFill" ${el.fillColor&&el.fillColor!=='transparent'?'checked':''}> ${I18n.get('prop_fill')}</label></div>`;
    }
    if (el.type === 'text' || el.type === 'textbox') {
      html += `<div class="prop-row"><span class="prop-label">${I18n.get('prop_font')}</span><select class="prop-input" data-prop="fontName"><option value="helv" ${el.fontName==='helv'?'selected':''}>Helvetica</option><option value="tiro" ${el.fontName==='tiro'?'selected':''}>Times Roman</option><option value="cour" ${el.fontName==='cour'?'selected':''}>Courier</option></select></div>`;
      html += `<div class="prop-row"><span class="prop-label">${I18n.get('prop_size')}</span><input type="number" class="prop-input prop-input-sm" data-prop="fontSize" value="${el.fontSize||14}" min="4" max="200"></div>`;
      if (el.type === 'textbox') {
        html += `<div class="prop-row"><span class="prop-label">${I18n.get('prop_align')}</span><select class="prop-input" data-prop="textAlign"><option value="left" ${el.textAlign==='left'?'selected':''}>${I18n.get('prop_left')}</option><option value="center" ${el.textAlign==='center'?'selected':''}>${I18n.get('prop_center')}</option><option value="right" ${el.textAlign==='right'?'selected':''}>${I18n.get('prop_right')}</option><option value="justify" ${el.textAlign==='justify'?'selected':''}>${I18n.get('prop_justify')}</option></select></div>`;
      }
      html += `<div style="margin-top:6px;"><span class="prop-label" style="display:block;margin-bottom:4px;">${I18n.get('prop_text')}</span><textarea class="prop-textarea" data-prop="text">${el.text||''}</textarea></div>`;
    }
    if (el.type === 'image') {
      html += `<div class="prop-row"><span class="prop-label">${I18n.get('prop_file')}</span><input type="text" class="prop-input" data-prop="imageFileName" value="${el.imageFileName||''}" placeholder="image.png"></div>`;
    }
    html += '</div>';
    panel.innerHTML = html;
    panel.querySelectorAll('[data-prop]').forEach(input => {
      const prop = input.dataset.prop;
      const handler = () => {
        if (prop === 'hasFill') el.fillColor = input.checked ? '#ffffff' : 'transparent';
        else if (input.type === 'number') el[prop] = parseFloat(input.value) || 0;
        else el[prop] = input.value;
        updateCodePanel(); State.requestRender();
      };
      input.addEventListener('input', handler);
      input.addEventListener('change', handler);
    });
  }

  // ========== ELEMENT LIST ==========
  function updateElementList() {
    const list = document.getElementById('elementList');
    if (!list) return;
    if (State.elements.length === 0) { list.innerHTML = `<p style="color:var(--text-dim);font-size:12px;padding:8px;">${I18n.get('elems_empty')}</p>`; return; }
    let html = '<ul class="element-list">';
    for (const el of State.elements) {
      if (el._temp) continue;
      const vn = CodeGen.varName(el);
      const sel = State.selectedIds.has(el.id) ? 'selected' : '';
      const label = el.type === 'text' ? `${vn}: "${(el.text||'').substring(0,15)}"` : vn;
      html += `<li class="${sel}" data-id="${el.id}"><span class="el-name">${label}</span><span class="el-delete" data-delete="${el.id}" title="Sil">✕</span></li>`;
    }
    html += '</ul>';
    list.innerHTML = html;
    list.querySelectorAll('li[data-id]').forEach(li => {
      li.addEventListener('click', (e) => {
        if (e.target.dataset.delete) { State.saveUndo(); deleteElement(parseInt(e.target.dataset.delete)); return; }
        const id = parseInt(li.dataset.id);
        if (e.ctrlKey) { if (State.selectedIds.has(id)) State.selectedIds.delete(id); else State.selectedIds.add(id); }
        else State.selectedIds = new Set([id]);
        setTool('select');
        updatePropertiesPanel(); updateElementList(); State.requestRender();
      });
    });
  }

  function deleteElement(id) {
    State.deleteElements(new Set([id]));
    updateCodePanel(); updateElementList(); updatePropertiesPanel(); State.requestRender();
  }

  // ========== LAYER ORDERING ==========
  function moveUp() {
    if (State.selectedIds.size !== 1) return;
    const id = [...State.selectedIds][0];
    const idx = State.elements.findIndex(e => e.id === id);
    if (idx < State.elements.length - 1) {
      State.saveUndo();
      [State.elements[idx], State.elements[idx+1]] = [State.elements[idx+1], State.elements[idx]];
      updateCodePanel(); updateElementList(); State.requestRender();
    }
  }
  function moveDown() {
    if (State.selectedIds.size !== 1) return;
    const id = [...State.selectedIds][0];
    const idx = State.elements.findIndex(e => e.id === id);
    if (idx > 0) {
      State.saveUndo();
      [State.elements[idx], State.elements[idx-1]] = [State.elements[idx-1], State.elements[idx]];
      updateCodePanel(); updateElementList(); State.requestRender();
    }
  }

  // ========== UTILS ==========
  function copyCode() {
    const code = CodeGen.generate(State.elements.filter(e => !e._temp), State.pageSize, State.scale, 'output.pdf', State.customW, State.customH);
    navigator.clipboard.writeText(code).then(() => showToast(I18n.get('msg_copied')));
  }
  function downloadCode() {
    const code = CodeGen.generate(State.elements.filter(e => !e._temp), State.pageSize, State.scale, 'output.pdf', State.customW, State.customH);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([code],{type:'text/python'})); a.download = 'pdf_generator.py'; a.click(); URL.revokeObjectURL(a.href);
    showToast(I18n.get('msg_downloaded'));
  }
  function showToast(msg) {
    const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2000);
  }
  function clearAll() {
    if (!confirm(I18n.get('msg_clear_confirm'))) return;
    State.saveUndo();
    State.elements = []; State.selectedIds = new Set(); State.nextId = 1; State.varCounters = {};
    updateCodePanel(); updatePropertiesPanel(); updateElementList(); State.requestRender();
  }

  return { init, copyCode, downloadCode, clearAll, undo, redo, applyCustomSize, moveUp, moveDown };
})();

document.addEventListener('DOMContentLoaded', App.init);
