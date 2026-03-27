/**
 * codegen.js — PyMuPDF Code Generation Engine (v2)
 * Converts canvas elements into PyMuPDF Python code.
 * Each element gets a unique variable name. Text is stored in variables.
 * Includes a parser for code→canvas sync.
 */
const CodeGen = (() => {
  const PAGE_SIZES = {
    A4:     { w: 595.28, h: 841.89, label: 'A4' },
    A5:     { w: 419.53, h: 595.28, label: 'A5' },
    Letter: { w: 612,    h: 792,    label: 'Letter' },
    Legal:  { w: 612,    h: 1008,   label: 'Legal' },
    A3:     { w: 841.89, h: 1190.55,label: 'A3' },
  };

  function colorToPy(hex) {
    if (!hex || hex === 'none' || hex === 'transparent') return 'None';
    const r = parseInt(hex.slice(1,3),16)/255;
    const g = parseInt(hex.slice(3,5),16)/255;
    const b = parseInt(hex.slice(5,7),16)/255;
    return `(${r.toFixed(3)}, ${g.toFixed(3)}, ${b.toFixed(3)})`;
  }

  function pyToColor(s) {
    const m = s.match(/\(([0-9.]+),\s*([0-9.]+),\s*([0-9.]+)\)/);
    if (!m) return '#000000';
    const r = Math.round(parseFloat(m[1])*255).toString(16).padStart(2,'0');
    const g = Math.round(parseFloat(m[2])*255).toString(16).padStart(2,'0');
    const b = Math.round(parseFloat(m[3])*255).toString(16).padStart(2,'0');
    return `#${r}${g}${b}`;
  }

  function varName(el, elements) {
    if (!elements) return `${el.type}_${el.id}`;
    let idx = 1;
    for (const e of elements) {
      if (e.id === el.id) break;
      if (e.type === el.type) idx++;
    }
    return `${el.type}_${idx}`;
  }

  function pt(val) { return +(val).toFixed(2); }

  // ========== GENERATORS ==========
  function genRect(el, allEls) {
    const vn = varName(el, allEls);
    const x0=pt(el.x),y0=pt(el.y),x1=pt(el.x+el.width),y1=pt(el.y+el.height);
    const lines = [`${vn}_rect = pymupdf.Rect(${x0}, ${y0}, ${x1}, ${y1})`];
    const params = [`${vn}_rect`, `color=${colorToPy(el.strokeColor)}`];
    if (el.fillColor && el.fillColor !== 'transparent') params.push(`fill=${colorToPy(el.fillColor)}`);
    params.push(`width=${el.strokeWidth||1}`);
    lines.push(`page.draw_rect(${params.join(', ')})`);
    return lines;
  }

  function genCircle(el, allEls) {
    const vn = varName(el, allEls);
    const cx=pt(el.x+el.width/2), cy=pt(el.y+el.height/2);
    const lines = [];
    if (Math.abs(el.width-el.height) < 2) {
      const r = pt(el.width/2);
      lines.push(`${vn}_center = pymupdf.Point(${cx}, ${cy})`);
      lines.push(`${vn}_radius = ${r}`);
      const p = [`${vn}_center`, `${vn}_radius`, `color=${colorToPy(el.strokeColor)}`];
      if (el.fillColor && el.fillColor !== 'transparent') p.push(`fill=${colorToPy(el.fillColor)}`);
      p.push(`width=${el.strokeWidth||1}`);
      lines.push(`page.draw_circle(${p.join(', ')})`);
    } else {
      const x0=pt(el.x),y0=pt(el.y),x1=pt(el.x+el.width),y1=pt(el.y+el.height);
      lines.push(`${vn}_rect = pymupdf.Rect(${x0}, ${y0}, ${x1}, ${y1})`);
      const p = [`${vn}_rect`, `color=${colorToPy(el.strokeColor)}`];
      if (el.fillColor && el.fillColor !== 'transparent') p.push(`fill=${colorToPy(el.fillColor)}`);
      p.push(`width=${el.strokeWidth||1}`);
      lines.push(`page.draw_oval(${p.join(', ')})`);
    }
    return lines;
  }

  function genDiamond(el, allEls) {
    const vn = varName(el, allEls);
    const cx=pt(el.x+el.width/2), cy=pt(el.y+el.height/2);
    const lines = [];
    lines.push(`${vn}_points = [pymupdf.Point(${cx}, ${pt(el.y)}), pymupdf.Point(${pt(el.x+el.width)}, ${cy}), pymupdf.Point(${cx}, ${pt(el.y+el.height)}), pymupdf.Point(${pt(el.x)}, ${cy})]`);
    lines.push(`${vn}_shape = page.new_shape()`);
    lines.push(`${vn}_shape.draw_polyline(${vn}_points)`);
    const fp = [`color=${colorToPy(el.strokeColor)}`];
    if (el.fillColor && el.fillColor !== 'transparent') fp.push(`fill=${colorToPy(el.fillColor)}`);
    fp.push(`width=${el.strokeWidth||1}`, `closePath=True`);
    lines.push(`${vn}_shape.finish(${fp.join(', ')})`);
    lines.push(`${vn}_shape.commit()`);
    return lines;
  }

  function genLine(el, allEls) {
    const vn = varName(el, allEls);
    return [
      `${vn}_start = pymupdf.Point(${pt(el.x)}, ${pt(el.y)})`,
      `${vn}_end = pymupdf.Point(${pt(el.x+el.width)}, ${pt(el.y+el.height)})`,
      `page.draw_line(${vn}_start, ${vn}_end, color=${colorToPy(el.strokeColor)}, width=${el.strokeWidth||1})`
    ];
  }

  function genArrow(el, allEls) {
    const lines = genLine(el, allEls);
    lines.push(`# Arrow head: use annotation or manual triangle`);
    return lines;
  }

  function genText(el, allEls) {
    const vn = varName(el, allEls);
    const esc = (el.text||'').replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,'\\n');
    return [
      `${vn}_text = "${esc}"`,
      `${vn}_point = pymupdf.Point(${pt(el.x)}, ${pt(el.y+(el.fontSize||14))})`,
      `page.insert_text(${vn}_point, ${vn}_text, fontsize=${el.fontSize||14}, fontname="${el.fontName||'helv'}", color=${colorToPy(el.strokeColor||'#000000')})`
    ];
  }

  function genTextBox(el, allEls) {
    const vn = varName(el, allEls);
    const esc = (el.text||'').replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,'\\n');
    const alignMap = {left:0,center:1,right:2,justify:3};
    const lines = [
      `${vn}_text = "${esc}"`,
      `${vn}_rect = pymupdf.Rect(${pt(el.x)}, ${pt(el.y)}, ${pt(el.x+el.width)}, ${pt(el.y+el.height)})`,
      `page.insert_textbox(${vn}_rect, ${vn}_text, fontsize=${el.fontSize||12}, fontname="${el.fontName||'helv'}", color=${colorToPy(el.strokeColor||'#000000')}, align=${alignMap[el.textAlign]||0})`
    ];
    if (el.showBorder !== false) {
      lines.push(`page.draw_rect(${vn}_rect, color=${colorToPy(el.borderColor||'#000000')}, width=${el.strokeWidth||0.5})`);
    }
    return lines;
  }

  function genImage(el, allEls) {
    const vn = varName(el, allEls);
    const path = (el.imageFileName||'image.png').replace(/\\/g,'/');
    return [
      `${vn}_path = "${path}"`,
      `${vn}_rect = pymupdf.Rect(${pt(el.x)}, ${pt(el.y)}, ${pt(el.x+el.width)}, ${pt(el.y+el.height)})`,
      `page.insert_image(${vn}_rect, filename=${vn}_path)`
    ];
  }

  function genPen(el, allEls) {
    if (!el.points || el.points.length < 2) return [];
    const vn = varName(el, allEls);
    const pts = el.points.map(p => `pymupdf.Point(${pt(p.x)}, ${pt(p.y)})`);
    return [
      `${vn}_points = [${pts.join(', ')}]`,
      `${vn}_shape = page.new_shape()`,
      `${vn}_shape.draw_polyline(${vn}_points)`,
      `${vn}_shape.finish(color=${colorToPy(el.strokeColor)}, width=${el.strokeWidth||1})`,
      `${vn}_shape.commit()`
    ];
  }

  const generators = { rect:genRect, circle:genCircle, diamond:genDiamond, line:genLine, arrow:genArrow, text:genText, textbox:genTextBox, image:genImage, pen:genPen };

  function generate(elements, pageSize, scale, outputFile='output.pdf', customW=595, customH=842) {
    const ps = PAGE_SIZES[pageSize];
    const w = ps ? ps.w : customW;
    const h = ps ? ps.h : customH;
    const label = ps ? ps.label : `${customW}x${customH}`;
    const lines = [`import pymupdf`, '', `doc = pymupdf.open()`, `page = doc.new_page(width=${w}, height=${h})  # ${label}`, ''];
    for (const el of elements) {
      const gen = generators[el.type];
      if (gen) { lines.push(`# --- ${varName(el, elements)} ---`); lines.push(...gen(el, elements)); lines.push(''); }
    }
    lines.push(`doc.save("${outputFile}")`, `doc.close()`, `print("PDF saved as ${outputFile}")`);
    return lines.join('\n');
  }

  // ========== SYNTAX HIGHLIGHTING ==========
  function highlightPython(code) {
    return code.split('\n').map(highlightLine).join('\n');
  }

  function highlightLine(line) {
    let s = line.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const ci = findComment(s);
    if (ci >= 0) return highlightTokens(s.slice(0,ci)) + '<span class="cm">' + s.slice(ci) + '</span>';
    return highlightTokens(s);
  }

  function findComment(s) {
    let inStr = false, sc = '';
    for (let i = 0; i < s.length; i++) {
      if (inStr) { if (s[i]==='\\'){i++;continue;} if (s[i]===sc) inStr=false; }
      else { if (s[i]==='"'||s[i]==="'"){inStr=true;sc=s[i];} else if (s[i]==='#') return i; }
    }
    return -1;
  }

  function highlightTokens(s) {
    const strs = [];
    s = s.replace(/"([^"\\]|\\.)*"/g, m => { strs.push(m); return `__S${strs.length-1}__`; });
    s = s.replace(/\b(import|from|as|def|class|return|if|else|elif|for|while|True|False|None|print)\b/g, '<span class="kw">$1</span>');
    s = s.replace(/\b([a-zA-Z_]\w*)\s*\(/g, '<span class="fn">$1</span>(');
    s = s.replace(/(?<![a-zA-Z_])(\d+\.?\d*)/g, '<span class="num">$1</span>');
    for (let i = 0; i < strs.length; i++) s = s.replace(`__S${i}__`, '<span class="str">' + strs[i] + '</span>');
    return s;
  }

  // ========== CODE → CANVAS PARSER ==========
  function parse(code) {
    const elements = [];
    const vars = {};
    const lines = code.split('\n');

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('import') || trimmed.startsWith('doc') || trimmed.startsWith('page = doc') || trimmed.startsWith('print')) continue;

      // Variable assignment: xxx_text = "..."
      let m = trimmed.match(/^(\w+)\s*=\s*"((?:[^"\\]|\\.)*)"/);
      if (m) { vars[m[1]] = m[2].replace(/\\n/g,'\n').replace(/\\"/g,'"').replace(/\\\\/g,'\\'); continue; }

      // Variable assignment: xxx_rect = pymupdf.Rect(...)
      m = trimmed.match(/^(\w+)\s*=\s*pymupdf\.Rect\(([^)]+)\)/);
      if (m) { vars[m[1]] = m[2].split(',').map(v=>parseFloat(v.trim())); continue; }

      // Variable assignment: xxx_point = pymupdf.Point(...)
      m = trimmed.match(/^(\w+)\s*=\s*pymupdf\.Point\(([^)]+)\)/);
      if (m) { vars[m[1]] = m[2].split(',').map(v=>parseFloat(v.trim())); continue; }

      // Variable assignment: xxx_radius = number
      m = trimmed.match(/^(\w+)\s*=\s*([0-9.]+)$/);
      if (m) { vars[m[1]] = parseFloat(m[2]); continue; }

      // Variable assignment: xxx_path = "..."
      m = trimmed.match(/^(\w+)\s*=\s*"([^"]*)"/);
      if (m) { vars[m[1]] = m[2]; continue; }

      // page.draw_rect(...)
      m = trimmed.match(/^page\.draw_rect\((\w+),/);
      if (m) {
        const rect = vars[m[1]];
        if (rect && rect.length === 4) {
          const el = { type:'rect', x:rect[0], y:rect[1], width:rect[2]-rect[0], height:rect[3]-rect[1] };
          const colorM = trimmed.match(/color=\(([^)]+)\)/);
          if (colorM) el.strokeColor = pyToColor('('+colorM[1]+')');
          const fillM = trimmed.match(/fill=\(([^)]+)\)/);
          if (fillM) el.fillColor = pyToColor('('+fillM[1]+')');
          const widthM = trimmed.match(/width=([0-9.]+)/);
          if (widthM) el.strokeWidth = parseFloat(widthM[1]);
          elements.push(el);
        }
        continue;
      }

      // page.insert_text(...)
      m = trimmed.match(/^page\.insert_text\((\w+),\s*(\w+)/);
      if (m) {
        const point = vars[m[1]];
        const text = vars[m[2]] || '';
        if (point && point.length === 2) {
          const el = { type:'text', x:point[0], text };
          const fsM = trimmed.match(/fontsize=([0-9.]+)/);
          el.fontSize = fsM ? parseFloat(fsM[1]) : 14;
          el.y = point[1] - el.fontSize;
          const fnM = trimmed.match(/fontname="(\w+)"/);
          if (fnM) el.fontName = fnM[1];
          const cM = trimmed.match(/color=\(([^)]+)\)/);
          if (cM) el.strokeColor = pyToColor('('+cM[1]+')');
          elements.push(el);
        }
        continue;
      }

      // page.insert_textbox(...)
      m = trimmed.match(/^page\.insert_textbox\((\w+),\s*(\w+)/);
      if (m) {
        const rect = vars[m[1]];
        const text = vars[m[2]] || '';
        if (rect && rect.length === 4) {
          const el = { type:'textbox', x:rect[0], y:rect[1], width:rect[2]-rect[0], height:rect[3]-rect[1], text };
          const fsM = trimmed.match(/fontsize=([0-9.]+)/);
          if (fsM) el.fontSize = parseFloat(fsM[1]);
          const fnM = trimmed.match(/fontname="(\w+)"/);
          if (fnM) el.fontName = fnM[1];
          const cM = trimmed.match(/color=\(([^)]+)\)/);
          if (cM) el.strokeColor = pyToColor('('+cM[1]+')');
          const alM = trimmed.match(/align=(\d)/);
          if (alM) el.textAlign = ['left','center','right','justify'][parseInt(alM[1])] || 'left';
          elements.push(el);
        }
        continue;
      }

      // page.draw_circle(...)
      m = trimmed.match(/^page\.draw_circle\((\w+),\s*(\w+)/);
      if (m) {
        const center = vars[m[1]];
        const radius = vars[m[2]] || parseFloat(m[2]);
        if (center && center.length === 2) {
          const r = typeof radius === 'number' ? radius : parseFloat(radius);
          const el = { type:'circle', x:center[0]-r, y:center[1]-r, width:r*2, height:r*2 };
          const cM = trimmed.match(/color=\(([^)]+)\)/);
          if (cM) el.strokeColor = pyToColor('('+cM[1]+')');
          const fM = trimmed.match(/fill=\(([^)]+)\)/);
          if (fM) el.fillColor = pyToColor('('+fM[1]+')');
          elements.push(el);
        }
        continue;
      }

      // page.draw_line(...)
      m = trimmed.match(/^page\.draw_line\((\w+),\s*(\w+)/);
      if (m) {
        const p1 = vars[m[1]], p2 = vars[m[2]];
        if (p1 && p2 && p1.length===2 && p2.length===2) {
          const el = { type:'line', x:p1[0], y:p1[1], width:p2[0]-p1[0], height:p2[1]-p1[1] };
          const cM = trimmed.match(/color=\(([^)]+)\)/);
          if (cM) el.strokeColor = pyToColor('('+cM[1]+')');
          const wM = trimmed.match(/width=([0-9.]+)/);
          if (wM) el.strokeWidth = parseFloat(wM[1]);
          elements.push(el);
        }
        continue;
      }

      // page.insert_image(...)
      m = trimmed.match(/^page\.insert_image\((\w+),\s*filename=(\w+)/);
      if (m) {
        const rect = vars[m[1]];
        const path = vars[m[2]] || '';
        if (rect && rect.length === 4) {
          elements.push({ type:'image', x:rect[0], y:rect[1], width:rect[2]-rect[0], height:rect[3]-rect[1], imageFileName:path });
        }
        continue;
      }
    }
    return elements;
  }

  return { generate, highlightPython, PAGE_SIZES, varName, parse };
})();
