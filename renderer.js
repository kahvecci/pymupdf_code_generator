/**
 * renderer.js — Canvas rendering engine
 */
const Renderer = (() => {
  let rafId = null;

  function startLoop() {
    (function loop() {
      if (State.needsRender) { render(); State.needsRender = false; }
      rafId = requestAnimationFrame(loop);
    })();
  }

  function render() {
    const { ctx, canvas, panX, panY, pdfW, pdfH, scale, elements, selectedIds } = State;
    const canvasW = canvas.width / (window.devicePixelRatio || 1);
    const canvasH = canvas.height / (window.devicePixelRatio || 1);
    ctx.clearRect(0, 0, canvasW, canvasH);

    ctx.save();
    ctx.translate(panX, panY);
    // Shadow
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pdfW * scale, pdfH * scale);
    ctx.shadowColor = 'transparent';

    // Grid lines if snap enabled
    if (State.snapEnabled && scale > 0.4) {
      ctx.strokeStyle = 'rgba(0,0,0,0.1)'; // Darkened from 0.04 to 0.1
      ctx.lineWidth = 1; // Thicker line
      const step = State.snapSize * scale;
      for (let x = 0; x <= pdfW * scale; x += step) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, pdfH * scale); ctx.stroke();
      }
      for (let y = 0; y <= pdfH * scale; y += step) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(pdfW * scale, y); ctx.stroke();
      }
    }

    // Clip to page
    ctx.beginPath();
    ctx.rect(0, 0, pdfW * scale, pdfH * scale);
    ctx.clip();

    for (const el of elements) renderElement(ctx, el, scale);
    ctx.restore();

    // Selection handles
    for (const id of selectedIds) {
      const el = elements.find(e => e.id === id);
      if (el) drawSelectionHandles(ctx, el, panX, panY, scale);
    }

    // Box-select rectangle
    if (State.isBoxSelecting && State.boxSelStart) {
      const bs = State.boxSelStart;
      const sx = panX + Math.min(bs.x, bs.cx) * scale;
      const sy = panY + Math.min(bs.y, bs.cy) * scale;
      const sw = Math.abs(bs.cx - bs.x) * scale;
      const sh = Math.abs(bs.cy - bs.y) * scale;
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.fillStyle = 'rgba(99,102,241,0.08)';
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeRect(sx, sy, sw, sh);
      ctx.setLineDash([]);
    }

    // Page border
    ctx.save();
    ctx.translate(panX, panY);
    ctx.strokeStyle = '#4f8ef7';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, 0, pdfW * scale, pdfH * scale);
    ctx.restore();
  }

  function renderElement(ctx, el, scale) {
    ctx.save();
    switch (el.type) {
      case 'rect':
        if (el.fillColor && el.fillColor !== 'transparent') {
          ctx.fillStyle = el.fillColor;
          ctx.fillRect(el.x * scale, el.y * scale, el.width * scale, el.height * scale);
        }
        ctx.strokeStyle = el.strokeColor || '#000';
        ctx.lineWidth = el.strokeWidth || 1;
        ctx.strokeRect(el.x * scale, el.y * scale, el.width * scale, el.height * scale);
        break;
      case 'circle': {
        const cx = (el.x + el.width/2) * scale, cy = (el.y + el.height/2) * scale;
        const rx = Math.abs(el.width/2) * scale, ry = Math.abs(el.height/2) * scale;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx || 1, ry || 1, 0, 0, Math.PI*2);
        if (el.fillColor && el.fillColor !== 'transparent') { ctx.fillStyle = el.fillColor; ctx.fill(); }
        ctx.strokeStyle = el.strokeColor || '#000'; ctx.lineWidth = el.strokeWidth || 1; ctx.stroke();
        break;
      }
      case 'diamond': {
        const cx = (el.x + el.width/2)*scale, cy = (el.y + el.height/2)*scale;
        const hw = (el.width/2)*scale, hh = (el.height/2)*scale;
        ctx.beginPath();
        ctx.moveTo(cx, cy - hh); ctx.lineTo(cx + hw, cy);
        ctx.lineTo(cx, cy + hh); ctx.lineTo(cx - hw, cy);
        ctx.closePath();
        if (el.fillColor && el.fillColor !== 'transparent') { ctx.fillStyle = el.fillColor; ctx.fill(); }
        ctx.strokeStyle = el.strokeColor || '#000'; ctx.lineWidth = el.strokeWidth || 1; ctx.stroke();
        break;
      }
      case 'line':
        ctx.beginPath();
        ctx.moveTo(el.x*scale, el.y*scale);
        ctx.lineTo((el.x+el.width)*scale, (el.y+el.height)*scale);
        ctx.strokeStyle = el.strokeColor || '#000'; ctx.lineWidth = el.strokeWidth || 1; ctx.stroke();
        break;
      case 'arrow': {
        const x1=el.x*scale, y1=el.y*scale, x2=(el.x+el.width)*scale, y2=(el.y+el.height)*scale;
        ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2);
        ctx.strokeStyle = el.strokeColor || '#000'; ctx.lineWidth = el.strokeWidth || 1; ctx.stroke();
        const ang = Math.atan2(y2-y1,x2-x1), hl = 12;
        ctx.beginPath(); ctx.moveTo(x2,y2);
        ctx.lineTo(x2-hl*Math.cos(ang-Math.PI/6), y2-hl*Math.sin(ang-Math.PI/6));
        ctx.lineTo(x2-hl*Math.cos(ang+Math.PI/6), y2-hl*Math.sin(ang+Math.PI/6));
        ctx.closePath(); ctx.fillStyle = el.strokeColor||'#000'; ctx.fill();
        break;
      }
      case 'text': {
        const fs = (el.fontSize||14)*scale;
        ctx.font = `${fs}px ${el.fontFamily||'Helvetica, Arial, sans-serif'}`;
        ctx.fillStyle = el.strokeColor||'#000'; ctx.textBaseline = 'top';
        const lines = (el.text||'').split('\n');
        let ty = el.y*scale;
        for (const l of lines) { ctx.fillText(l, el.x*scale, ty); ty += fs*1.2; }
        if (lines.length > 0) {
          const maxW = Math.max(...lines.map(l => ctx.measureText(l).width));
          el._renderW = maxW/scale; el._renderH = (fs*1.2*lines.length)/scale;
        }
        break;
      }
      case 'textbox': {
        const bx=el.x*scale, by=el.y*scale, bw=el.width*scale, bh=el.height*scale;
        if (el.fillColor && el.fillColor !== 'transparent') {
          ctx.fillStyle = el.fillColor; ctx.fillRect(bx,by,bw,bh);
        }
        if (el.showBorder !== false) {
          ctx.strokeStyle = el.borderColor||'#000'; ctx.lineWidth = el.strokeWidth||0.5;
          ctx.strokeRect(bx,by,bw,bh);
        }
        const fs = (el.fontSize||12)*scale;
        ctx.font = `${fs}px ${el.fontFamily||'Helvetica, Arial, sans-serif'}`;
        ctx.fillStyle = el.strokeColor||'#000'; ctx.textBaseline = 'top';
        const pad = 4*scale;
        wrapText(ctx, el.text||'', bx+pad, by+pad, bw-pad*2, fs*1.3, el.textAlign||'left');
        break;
      }
      case 'image': {
        const ix=el.x*scale, iy=el.y*scale, iw=el.width*scale, ih=el.height*scale;
        if (el._imgObj && el._imgObj.complete) { ctx.drawImage(el._imgObj,ix,iy,iw,ih); }
        else {
          ctx.fillStyle='#f0f0f0'; ctx.fillRect(ix,iy,iw,ih);
          ctx.strokeStyle='#ccc'; ctx.lineWidth=1; ctx.strokeRect(ix,iy,iw,ih);
          ctx.fillStyle='#999'; ctx.font=`${12*scale}px Inter,sans-serif`;
          ctx.textAlign='center'; ctx.textBaseline='middle';
          ctx.fillText(el.imageFileName||'Image', ix+iw/2, iy+ih/2); ctx.textAlign='start';
        }
        break;
      }
      case 'pen':
        if (el.points && el.points.length > 1) {
          ctx.beginPath(); ctx.moveTo(el.points[0].x*scale, el.points[0].y*scale);
          for (let i=1; i<el.points.length; i++) ctx.lineTo(el.points[i].x*scale, el.points[i].y*scale);
          ctx.strokeStyle = el.strokeColor||'#000'; ctx.lineWidth = el.strokeWidth||2;
          ctx.lineCap='round'; ctx.lineJoin='round'; ctx.stroke();
        }
        break;
    }
    ctx.restore();
  }

  function wrapText(ctx, text, x, y, maxW, lineH, align) {
    for (const para of text.split('\n')) {
      const words = para.split(' ');
      let line = '', cy = y;
      for (const word of words) {
        const test = line + (line?' ':'')+word;
        if (ctx.measureText(test).width > maxW && line) {
          drawAligned(ctx, line, x, cy, maxW, align); line = word; cy += lineH;
        } else line = test;
      }
      if (line) { drawAligned(ctx, line, x, cy, maxW, align); cy += lineH; }
      y = cy;
    }
  }

  function drawAligned(ctx, text, x, y, maxW, align) {
    const tw = ctx.measureText(text).width;
    let dx = x;
    if (align==='center') dx = x + (maxW-tw)/2;
    else if (align==='right') dx = x + maxW-tw;
    ctx.fillText(text, dx, y);
  }

  function getElementBounds(el) {
    if (el.type === 'text') return {x:el.x, y:el.y, w:el._renderW||80, h:el._renderH||20};
    if (el.type === 'line' || el.type === 'arrow') {
      const minX=Math.min(el.x,el.x+el.width), minY=Math.min(el.y,el.y+el.height);
      const maxX=Math.max(el.x,el.x+el.width), maxY=Math.max(el.y,el.y+el.height);
      return {x:minX, y:minY, w:maxX-minX||4, h:maxY-minY||4};
    }
    if (el.type === 'pen' && el.points) {
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
      for (const p of el.points) { minX=Math.min(minX,p.x); minY=Math.min(minY,p.y); maxX=Math.max(maxX,p.x); maxY=Math.max(maxY,p.y); }
      return {x:minX, y:minY, w:maxX-minX||4, h:maxY-minY||4};
    }
    return {x:el.x, y:el.y, w:el.width, h:el.height};
  }

  function drawSelectionHandles(ctx, el, panX, panY, scale) {
    const r = getElementBounds(el);
    const sx = panX + r.x*scale, sy = panY + r.y*scale;
    const sw = r.w*scale, sh = r.h*scale;
    const HS = State.HANDLE_SIZE;
    ctx.strokeStyle = '#6366f1'; ctx.lineWidth = 1.5;
    ctx.setLineDash([4,3]); ctx.strokeRect(sx,sy,sw,sh); ctx.setLineDash([]);
    const handles = getHandlePositions(sx,sy,sw,sh);
    for (const pos of Object.values(handles)) {
      ctx.fillStyle='#fff'; ctx.strokeStyle='#6366f1'; ctx.lineWidth=1.5;
      ctx.fillRect(pos.x-HS/2, pos.y-HS/2, HS, HS);
      ctx.strokeRect(pos.x-HS/2, pos.y-HS/2, HS, HS);
    }
  }

  function getHandlePositions(x,y,w,h) {
    return {nw:{x,y},n:{x:x+w/2,y},ne:{x:x+w,y},e:{x:x+w,y:y+h/2},se:{x:x+w,y:y+h},s:{x:x+w/2,y:y+h},sw:{x,y:y+h},w:{x,y:y+h/2}};
  }

  return { startLoop, render, getElementBounds, getHandlePositions };
})();
