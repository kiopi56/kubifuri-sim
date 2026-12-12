# 首振りシミュレーター

サッカーの「首振り（スキャン）」を一人称視点で体験する練習ツール。中盤の選手としてパスを受け、背中側を見に行き、受けた瞬間は記憶マップだけを頼りに次のプレーを選ぶ。

## 構成

- `index.html` — 本体（HTML・CSS・JavaScriptを1ファイルにまとめたもの）
- `three.min.js` — three.js r128（MIT License, Copyright 2010-2021 Three.js Authors）
- `fonts/` — 同梱フォント。どちらも SIL Open Font License 1.1
  - `BarlowCondensed-Bold.woff2` — 見出しの英数字（Copyright 2017 The Barlow Project Authors、ライセンス本文は `OFL-BarlowCondensed.txt`）
  - `NotoSansJP-subset.woff2` — 日本語。太さ400〜700の可変フォント（Copyright 2014-2021 Adobe、ライセンス本文は `OFL-NotoSansJP.txt`）

ビルドは不要。`index.html` をローカルサーバーで開けば動く。

```
python3 -m http.server 8000
# → http://localhost:8000/
```

### 文字を追加したとき

`NotoSansJP-subset.woff2` には `index.html` に出てくる文字しか入っていない。新しい漢字などを足すと、その文字だけ端末の代替フォントで表示される。次の手順で作り直す（要 `pip install fonttools brotli`）。

```
curl -L -o /tmp/noto.ttf 'https://raw.githubusercontent.com/google/fonts/main/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf'
fonttools varLib.instancer /tmp/noto.ttf wght=400:700 -o /tmp/noto-400-700.ttf
pyftsubset /tmp/noto-400-700.ttf --text-file=index.html --unicodes=U+0020-007E --layout-features='*' --flavor=woff2 --output-file=fonts/NotoSansJP-subset.woff2
```

## 経緯

2026-12-12 までの版は claude.ai のアーティファクトとして作った。この日にリポジトリへ移し、以後の改修はここで行う。

## 既知の課題（移行時点）

- three.js r128 は古い版。`outputEncoding` / `sRGBEncoding` など、新しい版で削除されたAPIを使っている
- 注記に引いている Jordet et al. (2020) の数値は、移行時点では原典と照合していない
- 自動テストはない。動作確認は人がブラウザで行う
