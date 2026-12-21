// sd-preset-sets v3: 主要設定＋スタイル・VAE・Clip skip・ControlNet・ADetailerまで保存/呼び出しする
// v3: Gradio 4.40 の Dropdown/Multiselect の実仕様に合わせて、ドロップダウンとスタイルを
//     選択肢クリック（mousedown）で確実に復元する。状態表示の上書き不具合も修正。
(function () {
  function $(id) { return document.getElementById(id); }
  var activeBox = null;
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function waitFor(fn, timeout) {
    var t0 = Date.now();
    timeout = timeout || 2000;
    while (Date.now() - t0 < timeout) {
      var v = fn();
      if (v) return v;
      await sleep(50);
    }
    return null;
  }
  function boxInput(kind) {
    var roots = [];
    if (activeBox) roots.push(activeBox);
    roots.push(document);
    for (var k = 0; k < roots.length; k++) {
      var el = roots[k].querySelector('[id^="preset_sets_' + kind + '"] textarea, [id^="preset_sets_' + kind + '"] input');
      if (el) return el;
    }
    return null;
  }
  function status(msg) { var i = boxInput('status'); if (i) { i.value = msg; fire(i); } }
  function isImg2img() {
    var t = document.querySelector('#tabs .tab-nav button.selected, #tabs button.selected');
    return t && /img2img/i.test(t.textContent || '');
  }
  function prefix() { return isImg2img() ? 'img2img' : 'txt2img'; }
  function inputOf(root) { return root ? root.querySelector('textarea, input, select') : null; }
  function val(id) { var i = inputOf($(id)); return i ? i.value : null; }
  function num(id) { var v = val(id); return v === null ? null : Number(v); }
  function checked(id) {
    var root = $(id); if (!root) return false;
    var c = root.querySelector('input[type=checkbox]');
    return c ? c.checked : false;
  }
  function fire(input) {
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function setVal(id, v) {
    if (v === null || v === undefined) return;
    var i = inputOf($(id)); if (!i) return;
    i.value = v; fire(i);
  }
  function setChecked(id, v) {
    var root = $(id); if (!root) return;
    var c = root.querySelector('input[type=checkbox]');
    if (c && c.checked !== !!v) c.click();
  }

  // ---- Gradio 4.40 Dropdown / Multiselect 対応 ----
  // 単一ドロップダウンの入力は role="listbox"。値は input の直接書き換えでは確定せず、
  // 選択肢 li.item への mousedown で確定する（DropdownOptions.svelte の仕様）。
  function dropdownInput(root) { return root ? root.querySelector('input[role="listbox"]') : null; }
  function labelMatch(liLabel, wanted) {
    if (liLabel === wanted) return true;
    // チェックポイント名の「name.safetensors [hash]」表記の揺れだけ吸収する
    if (liLabel && wanted && (liLabel.indexOf(wanted + ' [') === 0 || wanted.indexOf(liLabel + ' [') === 0)) return true;
    return false;
  }
  function findOption(root, label) {
    var items = root.querySelectorAll('ul.options li.item');
    for (var k = 0; k < items.length; k++) {
      if (labelMatch(items[k].getAttribute('aria-label'), label)) return items[k];
    }
    return null;
  }
  async function setDropdown(root, label) {
    if (!root || label === null || label === undefined || label === '') return false;
    var input = dropdownInput(root);
    if (!input) return false;
    if (labelMatch(input.value, label)) return true;
    input.focus();
    var li = await waitFor(function () { return findOption(root, label); }, 2000);
    if (!li) { input.blur(); return false; }
    li.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    var ok = await waitFor(function () { return labelMatch(input.value, label) ? true : null; }, 1500);
    return !!ok;
  }
  function tokenNames(root) {
    if (!root) return [];
    var names = [];
    root.querySelectorAll('.token > span').forEach(function (s) {
      var name = (s.textContent || '').trim();
      if (name) names.push(name);
    });
    return names;
  }
  async function setMultiselect(root, names) {
    names = names || [];
    if (!root) return { ok: false, missing: names.slice() };
    var input = root.querySelector('.secondary-wrap input') || inputOf(root);
    if (!input) return { ok: false, missing: names.slice() };
    var clear = root.querySelector('.token-remove.remove-all');
    if (clear) {
      clear.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await sleep(80);
    } else {
      var guard = 0;
      while (root.querySelector('.token .token-remove') && guard++ < 50) {
        root.querySelector('.token .token-remove').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        await sleep(30);
      }
    }
    if (names.length) {
      input.focus();
      await waitFor(function () { return root.querySelector('ul.options li.item'); }, 2000);
      for (var n = 0; n < names.length; n++) {
        var li = await waitFor(function () { return findOption(root, names[n]); }, 1500);
        if (!li) continue;
        if (li.getAttribute('aria-selected') !== 'true') {
          li.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
          await sleep(80);
        }
      }
      input.blur();
      await sleep(80);
    }
    var now = tokenNames(root);
    var missing = names.filter(function (name) { return now.indexOf(name) < 0; });
    return { ok: missing.length === 0, missing: missing };
  }

  // ---- 汎用スナップショット（ControlNet / ADetailer 用）----
  function snapshot(container) {
    var out = {};
    if (!container) return out;
    var roots = Array.prototype.slice.call(container.querySelectorAll('[id]')).reverse();
    var claimed = new Set();
    roots.forEach(function (root) {
      if (/^component-\d+$/.test(root.id)) return; // 自動採番IDは再起動で変わるため記録しない
      var inputs = Array.prototype.slice.call(root.querySelectorAll('textarea, input, select')).filter(function (i) { return i.type !== 'file'; });
      if (!inputs.length) return;
      var unclaimed = inputs.filter(function (i) { return !claimed.has(i); });
      if (!unclaimed.length) return;
      inputs.forEach(function (i) { claimed.add(i); });
      var radios = unclaimed.filter(function (i) { return i.type === 'radio'; });
      var checks = unclaimed.filter(function (i) { return i.type === 'checkbox'; });
      var dd = unclaimed.filter(function (i) { return i.getAttribute && i.getAttribute('role') === 'listbox'; })[0];
      if (radios.length) {
        var sel = radios.filter(function (r) { return r.checked; })[0];
        out[root.id] = { t: 'r', v: sel ? sel.value : null };
      } else if (checks.length > 1) {
        out[root.id] = { t: 'cg', v: checks.filter(function (c) { return c.checked; }).map(function (c) { return c.value; }) };
      } else if (checks.length === 1 && unclaimed.length === 1) {
        out[root.id] = { t: 'c', v: checks[0].checked };
      } else if (dd) {
        out[root.id] = { t: 'd', v: dd.value };
      } else if (root.querySelector('.token, .token-remove')) {
        out[root.id] = { t: 'm', v: tokenNames(root) };
      } else {
        out[root.id] = { t: 'v', v: unclaimed[0].value };
      }
    });
    return out;
  }
  var restoreFailed = [];
  async function restore(snap) {
    if (!snap) return;
    var ids = Object.keys(snap);
    for (var k = 0; k < ids.length; k++) {
      var id = ids[k], s = snap[id], root = $(id);
      if (/^component-\d+$/.test(id)) continue; // 旧形式の自動採番IDは対象外
      if (!root) continue;
      try {
      if (s.t === 'c') setChecked(id, s.v);
      else if (s.t === 'cg') {
        root.querySelectorAll('input[type=checkbox]').forEach(function (c) {
          var want = (s.v || []).indexOf(c.value) >= 0;
          if (c.checked !== want) c.click();
        });
      } else if (s.t === 'r') {
        root.querySelectorAll('input[type=radio]').forEach(function (c) {
          if (c.value === s.v && !c.checked) c.click();
        });
      } else if (s.t === 'd') {
        await setDropdown(root, s.v);
      } else if (s.t === 'm') {
        await setMultiselect(root, s.v);
      } else if (dropdownInput(root)) {
        // 旧形式（t:'v'）で保存されたドロップダウンも選択肢クリックで復元する
        await setDropdown(root, s.v);
      } else {
        setVal(id, s.v);
      }
      } catch (e) { restoreFailed.push(id); }
    }
  }
  function findAccordion(keyword) {
    var labels = document.querySelectorAll('.label-wrap span, .accordion .label-wrap');
    for (var k = 0; k < labels.length; k++) {
      if ((labels[k].textContent || '').indexOf(keyword) >= 0) {
        return labels[k].closest('.accordion, .gradio-accordion') || labels[k].parentElement;
      }
    }
    return null;
  }

  // ---- 収集 ----
  function collect() {
    var p = prefix();
    return {
      tab: p,
      checkpoint: val('setting_sd_model_checkpoint'),
      vae: val('setting_sd_vae'),
      prompt: val(p + '_prompt'),
      negative: val(p + '_neg_prompt'),
      styles: tokenNames($(p + '_styles')),
      steps: num(p + '_steps'),
      sampler: val(p + '_sampling'),
      scheduler: val(p + '_scheduler'),
      cfg: num(p + '_cfg_scale'),
      width: num(p + '_width'),
      height: num(p + '_height'),
      seed: num(p + '_seed'),
      batch_count: num(p + '_batch_count'),
      batch_size: num(p + '_batch_size'),
      hires: checked(p + '_enable_hr'),
      hr_scale: num(p + '_hr_scale'),
      hr_steps: num(p + '_hr_second_pass_steps'),
      denoising: num(p + '_denoising_strength'),
      hr_upscaler: val(p + '_hr_upscaler'),
      controlnet: snapshot(findAccordion('ControlNet')),
      adetailer: snapshot(findAccordion('ADetailer'))
    };
  }
  async function collectAll() {
    var preset = collect();
    try {
      var r = await fetch('/sdapi/v1/options');
      if (r.ok) {
        var opts = await r.json();
        if (opts.sd_model_checkpoint) preset.checkpoint = opts.sd_model_checkpoint;
        if (opts.sd_vae !== undefined && opts.sd_vae !== null) preset.vae = opts.sd_vae;
        if (opts.CLIP_stop_at_last_layers !== undefined) preset.clip_skip = opts.CLIP_stop_at_last_layers;
      }
    } catch (e) { /* --api 無効時は画面の値のまま保存する */ }
    return preset;
  }

  // ---- 適用 ----
  async function applyModelSettings(p, report) {
    var apiOpts = {};
    if (p.checkpoint) {
      var ckRoot = $('setting_sd_model_checkpoint');
      if (ckRoot) {
        if (!(await setDropdown(ckRoot, p.checkpoint))) {
          apiOpts.sd_model_checkpoint = p.checkpoint;
          report.failedDropdowns.push('モデル');
        }
      } else {
        apiOpts.sd_model_checkpoint = p.checkpoint;
      }
    }
    if (p.vae) {
      var vaeRoot = $('setting_sd_vae');
      if (vaeRoot) {
        if (!(await setDropdown(vaeRoot, p.vae))) {
          apiOpts.sd_vae = p.vae;
          report.failedDropdowns.push('VAE');
        }
      } else {
        apiOpts.sd_vae = p.vae;
      }
    }
    if (p.clip_skip !== undefined && p.clip_skip !== null) {
      if ($('setting_CLIP_stop_at_last_layers')) setVal('setting_CLIP_stop_at_last_layers', p.clip_skip);
      else apiOpts.CLIP_stop_at_last_layers = p.clip_skip;
    }
    if (Object.keys(apiOpts).length) {
      try {
        await fetch('/sdapi/v1/options', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(apiOpts) });
      } catch (e) { /* 画面側で戻せた分は適用済み */ }
    }
  }
  async function apply(p) {
    var report = { missingStyles: [], failedDropdowns: [], errors: [] };
    async function step(name, fn) { try { await fn(); } catch (e) { report.errors.push(name); } }
    var pre = (p.tab === 'img2img' || p.tab === 'txt2img') ? p.tab : prefix();
    setVal(pre + '_prompt', p.prompt);
    setVal(pre + '_neg_prompt', p.negative);
    if (p.sampler && !(await setDropdown($(pre + '_sampling'), p.sampler))) report.failedDropdowns.push('サンプラー');
    if (p.scheduler && !(await setDropdown($(pre + '_scheduler'), p.scheduler))) report.failedDropdowns.push('スケジューラ');
    setVal(pre + '_steps', p.steps);
    setVal(pre + '_cfg_scale', p.cfg);
    setVal(pre + '_width', p.width);
    setVal(pre + '_height', p.height);
    setVal(pre + '_seed', p.seed);
    setVal(pre + '_batch_count', p.batch_count);
    setVal(pre + '_batch_size', p.batch_size);
    if (pre === 'txt2img') {
      setChecked(pre + '_enable_hr', p.hires);
      setVal(pre + '_hr_scale', p.hr_scale);
      setVal(pre + '_hr_second_pass_steps', p.hr_steps);
      setVal(pre + '_denoising_strength', p.denoising);
      if (p.hr_upscaler && !(await setDropdown($(pre + '_hr_upscaler'), p.hr_upscaler))) report.failedDropdowns.push('高解像度アップスケーラー');
    } else {
      setVal(pre + '_denoising_strength', p.denoising);
    }
    await step('スタイル', async function () {
      var st = await setMultiselect($(pre + '_styles'), p.styles || []);
      report.missingStyles = st.missing;
    });
    await step('ControlNet', function () { return restore(p.controlnet); });
    await step('ADetailer', function () { return restore(p.adetailer); });
    await step('モデル設定', function () { return applyModelSettings(p, report); });
    return report;
  }

  function refreshList(s) {
    var b = $('preset_sets_refresh' + (s || ''));
    if (b) { var btn = b.tagName === 'BUTTON' ? b : b.querySelector('button'); if (btn) btn.click(); }
  }
  function post(path, body) {
    return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json(); });
  }
  function bindOne(s) {
    var save = $('preset_sets_save' + s), load = $('preset_sets_load' + s), del = $('preset_sets_delete' + s);
    if (!save || save.dataset.bound) return;
    save.dataset.bound = '1';
    var box = save.closest('.accordion, .gradio-accordion') || document;
    [save, load, del].forEach(function (b) {
      if (b) b.addEventListener('click', function () { activeBox = box; }, true);
    });
    save.addEventListener('click', async function () {
      var name = (val('preset_sets_newname' + s) || '').trim() || (val('preset_sets_name' + s) || '').trim();
      try {
        var preset = await collectAll();
        var r = await post('/preset-sets/save', { name: name, preset: preset });
        status(r.msg);
        refreshList(s);
      } catch (e) { status('保存に失敗しました'); }
    });
    load.addEventListener('click', async function () {
      var name = val('preset_sets_name' + s);
      status('呼び出し中…');
      restoreFailed = [];
      try {
        var r = await post('/preset-sets/load', { name: name });
        if (!r.ok) { status(r.msg); return; }
        var report = await apply(r.preset);
        var msg = '呼び出しました: ' + name;
        var notes = [];
        if (report.missingStyles.length) notes.push('スタイル「' + report.missingStyles.join('、') + '」は見つかりませんでした');
        if (report.failedDropdowns.length) notes.push(report.failedDropdowns.join('、') + 'は戻せませんでした');
        if (report.errors && report.errors.length) notes.push(report.errors.join('、') + 'でエラー');
        if (restoreFailed.length) notes.push('戻せなかった項目: ' + restoreFailed.join('、'));
        if (notes.length) msg += '（' + notes.join('／') + '）';
        status(msg);
      } catch (e) { status('呼び出しに失敗しました'); }
    });
    del.addEventListener('click', function () {
      var name = val('preset_sets_name' + s);
      post('/preset-sets/delete', { name: name }).then(function (r) {
        status(r.msg);
        refreshList(s);
      });
    });
  }
  function bind() { bindOne('_txt'); bindOne('_img'); }
  var timer = setInterval(function () { bind(); if ($('preset_sets_save_txt') && $('preset_sets_save_txt').dataset.bound) clearInterval(timer); }, 500);
})();
