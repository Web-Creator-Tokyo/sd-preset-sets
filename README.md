sd-preset-sets: モデル・プロンプト・設定をセット保存する拡張

■ 入れ方
1. このフォルダ「sd-preset-sets」を、SD WebUIの extensions フォルダに入れる
   例: C:\...\stable-diffusion-webui\extensions\sd-preset-sets
2. WebUIを再起動する（または Settings → Reload UI）
3. txt2img / img2img タブの下部に「セット保存」アコーディオンが増える

■ 使い方
- 保存: セット名を入れて「現在の設定を保存」
- 呼び出し: 一覧から選んで「呼び出す」
- 削除: 一覧から選んで「削除」

■ 保存されるもの
Checkpoint（モデル）、プロンプト、ネガティブプロンプト、サンプラー、スケジューラ、
ステップ数、CFG、幅・高さ、シード、バッチ回数・サイズ、
高解像度補助（有効/無効・倍率・ステップ・ノイズ除去強度・アップスケーラー）、
スタイルの選択、VAE、Clip skip、ControlNetとADetailerのアコーディオン内設定一式
LoRAはプロンプト内の <lora:...> として一緒に保存されます。
保存先は presets.json（このフォルダ内）です。

※ スタイルの選択は記録されますが、呼び出し時は画面の仕様上、手動で選び直す必要があります（呼び出し時に名前を表示します）。
