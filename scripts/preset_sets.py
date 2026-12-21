# sd-preset-sets: モデル・プロンプト・設定を「セット」として保存し、いつでも呼び出す拡張
import os, json
import gradio as gr
from modules import scripts, script_callbacks

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STORE = os.path.join(BASE, "presets.json")

def load_store():
    if os.path.exists(STORE):
        try:
            with open(STORE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}
    return {}

def save_store(data):
    with open(STORE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

class Script(scripts.Script):
    def title(self):
        return "セット保存"

    def show(self, is_img2img):
        return scripts.AlwaysVisible

    def ui(self, is_img2img):
        sfx = '_img' if is_img2img else '_txt'
        with gr.Accordion('セット保存（モデル・プロンプト・設定）', open=False):
            with gr.Row():
                name_dd = gr.Dropdown(label='保存済みセット', choices=sorted(load_presets().keys()),
                                      allow_custom_value=False, elem_id='preset_sets_name' + sfx, scale=3)
                gr.Button('呼び出す', variant='primary', elem_id='preset_sets_load' + sfx, scale=1)
                gr.Button('削除', elem_id='preset_sets_delete' + sfx, scale=1)
            with gr.Row():
                gr.Textbox(label='新しいセット名', placeholder='名前を入れて保存', elem_id='preset_sets_newname' + sfx, scale=3)
                gr.Button('現在の設定を保存', elem_id='preset_sets_save' + sfx, scale=1)
                refresh_btn = gr.Button('一覧を更新', elem_id='preset_sets_refresh' + sfx, scale=1)
            gr.Textbox(label="状態", interactive=False, elem_id="preset_sets_status" + sfx)
            refresh_btn.click(fn=lambda: gr.update(choices=sorted(load_presets().keys())), outputs=[name_dd])
        return []

def api_routes(demo, app):
    from fastapi import Request
    from fastapi.responses import JSONResponse

    @app.get("/preset-sets/list")
    async def list_presets():
        return JSONResponse({"names": sorted(load_store().keys())})

    @app.post("/preset-sets/save")
    async def save_preset(request: Request):
        body = await request.json()
        name = (body.get("name") or "").strip()
        if not name:
            return JSONResponse({"ok": False, "msg": "名前を入れてください"})
        data = load_store()
        data[name] = body.get("preset", {})
        save_store(data)
        return JSONResponse({"ok": True, "msg": f"保存しました: {name}", "names": sorted(data.keys())})

    @app.post("/preset-sets/load")
    async def load_preset(request: Request):
        body = await request.json()
        data = load_store()
        p = data.get(body.get("name", ""))
        if p is None:
            return JSONResponse({"ok": False, "msg": "セットが見つかりません"})
        return JSONResponse({"ok": True, "preset": p})

    @app.post("/preset-sets/delete")
    async def delete_preset(request: Request):
        body = await request.json()
        data = load_store()
        name = body.get("name", "")
        if name in data:
            del data[name]
            save_store(data)
            return JSONResponse({"ok": True, "msg": f"削除しました: {name}", "names": sorted(data.keys())})
        return JSONResponse({"ok": False, "msg": "セットが見つかりません"})

script_callbacks.on_app_started(api_routes)
