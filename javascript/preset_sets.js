// sd-preset-sets v2: 主要設定＋スタイル・VAE・Clip skip・ControlNet・ADetailerまで保存する
(function () {
  function $(id) { return document.querySelector('#' + id); }
  var activeBox = null;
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
  // 汎用スナップショット: コンテナ内の全入力（id付き）を {id: {type, value}} で保存
  function snapshot(container) {
    var out = {};
    if (!container) return out;
    container.querySelectorAll('[id]').forEach(function (root) {
      var i = inputOf(root);
      if (!i) return;
      if (i.type === 'checkbox') out[root.id] = { t: 'c', v: i.checked };
      else if (i.type === 'file') return;
      else out[root.id] = { t: 'v', v: i.value };
    });
    return out;
  }
  function restore(snap) {
    if (!snap) return;
    Object.keys(snap).forEach(function (id) {
      var s = snap[id];
      if (s.t === 'c') setChecked(id, s.v); else setVal(id, s.v);
    });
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
  function stylesSelected(p) {
    var root = $(p + '_styles');
    if (!root) return [];
    var sel = [];
    root.querySelectorAll('.token, .selected, [aria-selected="true"]').forEach(function (t) {
      var name = (t.textContent || '').trim();
      if (name) sel.push(name);
    });
    if (!sel.length) {
      var i = inputOf(root);
      if (i && i.value) sel = i.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    }
    return sel;
  }
  function collect() {
    var p = prefix();
    return {
      checkpoint: val('setting_sd_model_checkpoint'),
      vae: val('setting_sd_vae'),
      prompt: val(p + '_prompt'),
      negative: val(p + '_neg_prompt'),
      styles: stylesSelected(p),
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
  function applyOptions(p) {
    var opts = {};
    if (p.checkpoint) opts.sd_model_checkpoint = p.checkpoint;
    if (p.vae) opts.sd_vae = p.vae;
    if (Object.keys(opts).length) {
      fetch('/sdapi/v1/options', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(opts) });
    }
  }
  function apply(p) {
    var pre = prefix();
    setVal(pre + '_prompt', p.prompt);
    setVal(pre + '_neg_prompt', p.negative);
    setVal(pre + '_steps', p.steps);
    setVal(pre + '_sampling', p.sampler);
    setVal(pre + '_scheduler', p.scheduler);
    setVal(pre + '_cfg_scale', p.cfg);
    setVal(pre + '_width', p.width);
    setVal(pre + '_height', p.height);
    setVal(pre + '_seed', p.seed);
    setVal(pre + '_batch_count', p.batch_count);
    setVal(pre + '_batch_size', p.batch_size);
    setChecked(pre + '_enable_hr', p.hires);
    setVal(pre + '_hr_scale', p.hr_scale);
    setVal(pre + '_hr_second_pass_steps', p.hr_steps);
    setVal(pre + '_denoising_strength', p.denoising);
    setVal(pre + '_hr_upscaler', p.hr_upscaler);
    restore(p.controlnet);
    restore(p.adetailer);
    applyOptions(p);
    status('呼び出しました' + (p.styles && p.styles.length ? '（スタイル: ' + p.styles.join(', ') + ' は手動で選択してください）' : ''));
  }
  function refreshList() {
    fetch('/preset-sets/list').then(function (r) { return r.json(); }).then(function (r) {
      var i = boxInput('list');
      if (i) { i.value = r.names.length ? r.names.join(' / ') : '（なし）'; fire(i); }
    }).catch(function () {});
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
    save.addEventListener('click', function () {
      var name = val('preset_sets_name' + s);
      var preset = collect();
      fetch('/sdapi/v1/options').then(function (r) { return r.json(); }).then(function (opts) {
        preset.clip_skip = opts.CLIP_stop_at_last_layers;
      }).catch(function () {}).then(function () {
        return post('/preset-sets/save', { name: name, preset: preset });
      }).then(function (r) {
        status(r.msg);
        refreshList();
      }).catch(function () { status('保存に失敗しました'); });
    });
    load.addEventListener('click', function () {
      var name = val('preset_sets_name' + s);
      post('/preset-sets/load', { name: name }).then(function (r) {
        if (!r.ok) { status(r.msg); return; }
        var p = r.preset;
        if (p.clip_skip !== undefined && p.clip_skip !== null) {
          fetch('/sdapi/v1/options', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ CLIP_stop_at_last_layers: p.clip_skip }) });
        }
        try { apply(p); } catch (e) {}
        status('呼び出しました: ' + name);
        setTimeout(function () { status('呼び出しました: ' + name); }, 1500);
      });
    });
    del.addEventListener('click', function () {
      var name = val('preset_sets_name' + s);
      post('/preset-sets/delete', { name: name }).then(function (r) {
        status(r.msg);
        refreshList();
      });
    });
    var ref = $('preset_sets_refresh' + s);
    if (ref) ref.addEventListener('click', refreshList);
  }
  function bind() { bindOne('_txt'); bindOne('_img'); refreshList(); }
  var timer = setInterval(function () { bind(); if ($('preset_sets_save_txt') && $('preset_sets_save_txt').dataset.bound) clearInterval(timer); }, 500);
})();
