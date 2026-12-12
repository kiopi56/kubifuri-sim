# 首振りシミュレーター

サッカーの「首振り（スキャン）」を一人称視点で体験する練習ツール。中盤の選手としてパスを受け、背中側を見に行き、受けた瞬間は記憶マップだけを頼りに次のプレーを選ぶ。

## 構成

- `index.html` — 本体（HTML・CSS・JavaScriptを1ファイルにまとめたもの）
- `three.min.js` — three.js r128（MIT License, Copyright 2010-2021 Three.js Authors）

ビルドは不要。`index.html` をローカルサーバーで開けば動く。

```
python3 -m http.server 8000
# → http://localhost:8000/
```

## 経緯

2026-12-12 までの版は claude.ai のアーティファクトとして作った。この日にリポジトリへ移し、以後の改修はここで行う。

## 既知の課題（移行時点）

- Google Fonts を外部から読み込んでいる（オフラインでは代替フォントになる）
- three.js r128 は古い版。`outputEncoding` / `sRGBEncoding` など、新しい版で削除されたAPIを使っている
- 注記に引いている Jordet et al. (2020) の数値は、移行時点では原典と照合していない
- 自動テストはない。動作確認は人がブラウザで行う
