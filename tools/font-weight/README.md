# Font weight

Rushford Clean comes in one weight. The site uses a lighter copy of it (UV, 17 Dec: "use a lower weight for custom font"), made by `thin.py` from the original, `rushford-clean-regular.otf`, which stays here and is never published.

**To change the weight:** set `PULL` in `thin.py` (font units pulled in all round, of 1000; 0 is the original, 20 is today's), then

```
pip install fonttools skia-pathops brotli
python tools/font-weight/thin.py
```

It writes the three files in `src/resources/fonts/`. Then look at the match page and a competition page on a phone.

| What | Detail |
|---|---|
| Thinner strokes | Each letter loses `PULL` all round, then is stretched back to its height: the capitals stay 1.05 of the size, so every rule that trims to them still holds |
| Its line, in the file | As much room above the capitals as below the baseline (`ROOM`, 90), the same in all three places a browser reads it. So the capitals sit in the middle of any line in every browser, Safari too, and no stylesheet corrects it (UV, 17 Dec) |
| Same spacing | Each letter's advance loses 2 `PULL`, so the gaps between letters are as before and words come out a little narrower |
| Measured on the regular weight | The match page's `--mv-word-stem` (0.23; 0.17 at 20) and a digit's width, 0.65 (0.58 at 20), in `match.css`. Left as they were on 17 Dec |
