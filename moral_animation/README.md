# Telugu animated moral stories — isolated proof of concept

**Safety:** This branch does not alter existing automation and never uploads to YouTube, edits state, or reads secrets. Do not merge or enable scheduled publishing until a narrated preview has been rendered and reviewed. If any test fails, keep `main` and its current workflows untouched.

The first original story uses five animated scenes with a consistent rabbit and bird, moving characters, weather changes, and Telugu captions. Artwork is drawn programmatically; no image/video API is used. Edge TTS then gTTS supply narration without a new paid API or key, but external service availability and applicable usage terms must be checked before production. If both voices fail, the render fails instead of producing a silent video.

In a Linux environment with FFmpeg, Noto Telugu and Python installed:

```sh
python -m pip install 'Pillow>=11,<14' edge-tts gTTS
python moral_animation/render.py --silent-test --quick --out /tmp/smoke
python moral_animation/render.py --out /tmp/moral-preview
```

The quick smoke test is intentionally silent and must never be published.
The full run creates a narrated 720×1280 MP4. Preview workflow artifacts are not YouTube uploads.

This is an initial style/technical prototype (one curated story, two original characters, limited scenes); production still needs a varied and duplicate-safe original story catalog/generator, verified TTS reliability/terms, appropriate audience designation, a controlled publishing integration and an explicit rollback path. Do not switch existing production behavior until all these checks pass.
