/**
 * i18n.js — Simple translation system
 */
const I18n = (() => {
  let currentLang = 'en';

  const dict = {
    // --- TOP BAR ---
    'title': { en: 'PDF CODE GENERATOR', tr: 'PDF KOD OLUŞTURUCU' },
    'page_size': { en: 'Custom Size…', tr: 'Özel Boyut…' },
    'apply_btn': { en: 'Apply', tr: 'Uygula' },
    'undo_title': { en: 'Undo (Ctrl+Z)', tr: 'Geri Al (Ctrl+Z)' },
    'redo_title': { en: 'Redo (Ctrl+Y)', tr: 'Yinele (Ctrl+Y)' },
    'snap_label': { en: 'Snap', tr: 'Snap' },
    'snap_title': { en: 'Snap to Grid', tr: 'Kılavuz Çizgilerine Yapış' },
    'clear_btn': { en: 'Clear', tr: 'Temizle' },
    'clear_title': { en: 'Clear All', tr: 'Hepsini Sil' },
    
    // --- TOOLBAR ---
    'tool_select': { en: 'Select (V)', tr: 'Seç (V)' },
    'tool_rect': { en: 'Rectangle (R)', tr: 'Dikdörtgen (R)' },
    'tool_diamond': { en: 'Diamond (D)', tr: 'Eşkenar Dörtgen (D)' },
    'tool_circle': { en: 'Circle / Ellipse (C)', tr: 'Daire / Elips (C)' },
    'tool_arrow': { en: 'Arrow (A)', tr: 'Ok (A)' },
    'tool_line': { en: 'Line (L)', tr: 'Çizgi (L)' },
    'tool_pen': { en: 'Pen (P)', tr: 'Kalem (P)' },
    'tool_text': { en: 'Text (T)', tr: 'Metin (T)' },
    'tool_textbox': { en: 'TextBox (B)', tr: 'Metin Kutusu (B)' },
    'tool_image': { en: 'Image (I)', tr: 'Resim (I)' },
    'tool_eraser': { en: 'Eraser (E)', tr: 'Silgi (E)' },

    // --- RIGHT PANEL ---
    'props_header': { en: 'Properties', tr: 'Özellikler' },
    'props_empty': { en: 'Select an element', tr: 'Bir eleman seçin' },
    'elems_header': { en: 'Elements', tr: 'Elemanlar' },
    'elems_empty': { en: 'No elements yet', tr: 'Henüz eleman yok' },
    'layer_up': { en: 'Bring Forward', tr: 'Öne Getir' },
    'layer_down': { en: 'Send Backward', tr: 'Arkaya Gönder' },

    // --- BOTTOM PANEL ---
    'code_title': { en: 'PyMuPDF Code', tr: 'PyMuPDF Kodu' },
    'edit_toggle': { en: 'Edit', tr: 'Düzenle' },
    'copy_btn': { en: 'Copy', tr: 'Kopyala' },
    'download_btn': { en: 'Download (.py)', tr: 'İndir (.py)' },

    // --- JAVASCRIPT MESSAGES ---
    'msg_copied': { en: 'Code copied to clipboard!', tr: 'Kod panoya kopyalandı!' },
    'msg_downloaded': { en: 'Code downloaded!', tr: 'Kod indirildi!' },
    'msg_clear_confirm': { en: 'Are you sure you want to delete all elements?', tr: 'Tüm elemanları silmek istediğinize emin misiniz?' },
    'msg_undo': { en: 'Undo', tr: 'Geri alındı' },
    'msg_redo': { en: 'Redo', tr: 'Yinelendi' },
    'msg_parsed': { en: 'elements updated', tr: 'eleman güncellendi' },
    'msg_parse_err': { en: 'Parse error: ', tr: 'Kod ayrıştırma hatası: ' },
    
    // --- PROPERTIES DYNAMIC ---
    'prop_stroke': { en: 'Stroke', tr: 'Çizgi' },
    'prop_fill': { en: 'Fill', tr: 'Dolgu' },
    'prop_font': { en: 'Font', tr: 'Font' },
    'prop_size': { en: 'Size', tr: 'Boyut' },
    'prop_align': { en: 'Align', tr: 'Hiza' },
    'prop_left': { en: 'Left', tr: 'Sol' },
    'prop_center': { en: 'Center', tr: 'Orta' },
    'prop_right': { en: 'Right', tr: 'Sağ' },
    'prop_justify': { en: 'Justify', tr: 'İki Yana' },
    'prop_text': { en: 'Text', tr: 'Metin' },
    'prop_file': { en: 'File', tr: 'Dosya' },
    'prop_multi_sel': { en: 'SELECTED', tr: 'ELEMAN SEÇİLİ' },
    'prop_multi_desc': { en: 'Multiple elements selected. You can move or delete them.', tr: 'Birden fazla eleman seçili. Taşıyabilir veya silebilirsiniz.' },
  };

  function setLang(lang) {
    if (!['en', 'tr'].includes(lang)) return;
    currentLang = lang;
    document.documentElement.lang = lang;
    updateDOM();
  }

  function get(key) {
    if (!dict[key]) return key;
    return dict[key][currentLang];
  }

  function updateDOM() {
    // Update elements with data-i18n attribute (text content)
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (dict[key]) el.textContent = dict[key][currentLang];
    });

    // Update elements with data-i18n-title attribute (title attribute)
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      const key = el.getAttribute('data-i18n-title');
      if (dict[key]) el.setAttribute('title', dict[key][currentLang]);
    });
  }

  return { init: () => setLang('en'), setLang, get, currentLang: () => currentLang };
})();
