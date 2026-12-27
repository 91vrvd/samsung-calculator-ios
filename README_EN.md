<div align="center">

<img src="Web/icons/icon-512.png" width="84" height="84" alt="Samsung-Style Calculator icon">

# Samsung-Style Calculator

Offline iPhone tape-style calculator with zero ads, zero accounts, and local-only storage.

[中文](README.md) | **English**

</div>

---

> Disclaimer: Independent personal project, not affiliated with Samsung Electronics.

## Download

**Latest: `v1.2.0` · iOS (Unsigned IPA)**

- [Download SamsungCalculator-1.2.0-iOS.ipa](https://github.com/91vrvd/samsung-calculator-ios/releases/download/v1.2.0/SamsungCalculator-1.2.0-iOS.ipa) · [Latest Release](https://github.com/91vrvd/samsung-calculator-ios/releases/latest)
- Requirements: iPhone, **iOS 16.0+**.
- Sideloading: Unsigned IPA for SideStore / AltStore / TrollStore / Sideloadly / ESign. Free Apple ID signatures expire every 7 days — install over the existing app to keep local history.

## Features at a Glance

An ad-free, account-free, local-only tape-style iPhone calculator bringing together: **running calculation history** (exact decimals, direct negative input, and iPhone-style percentages), **continuous Chinese voice calculation**, **frosted-glass row actions** (notes, subtotals, totals, copy result/line, customizable tap-to-paste & continue calculating), **per-row translucent color highlights & emoji/image-sampled badges** persisted with history, **Mandarin voice key readout**, **1:1 metric ruler**, **built-in unit conversion**, **adaptive light/dark glass UI**, and local web preview plus Xcode / SideStore IPA packaging.

**v1.2.0 Release**: First downloadable unsigned IPA featuring continuous Chinese voice calculation, customizable history tap paste, and a 1:1 metric ruler.

## Highlights

- **Tape-style arithmetic**: Running history above the keypad with exact decimals, direct negative input, and familiar percentage behavior.
- **Notes & quick actions**: Tap any row to add notes, calculate subtotals/totals, or copy formulas and results.
- **Color tags & markers**: Highlight individual rows with translucent tints, custom sampled colors, emojis, or image badges.
- **Voice feedback & unit conversion**: Mandarin key readout, unit converter, and adaptive light/dark glass UI.

## Preview & Build

```bash
node build.mjs
python3 -m http.server 8765 --directory Web
node --test tests/*.test.mjs
```

- Open `iOS/XiaoMingCalc.xcodeproj`, pick your Signing Team on `XiaoMingCalc`, and run on your iPhone (free Apple ID signing refreshes every 7 days — install over the existing app to keep data).
- Run `./build-ipa.sh` to generate an unsigned IPA for SideStore.

## Assets & Privacy

- Sound clips under `Web/sounds/` are not verified for redistribution/commercial licensing; replace them before redistributing.
- All records stay strictly on-device.

---

<p align="center">
  <a href="https://github.com/91vrvd/samsung-calculator-ios/issues">Issues</a> ·
  <a href="https://github.com/91vrvd">91vrvd</a>
</p>
