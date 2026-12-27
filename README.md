<div align="center">

<img src="Web/icons/icon-512.png" width="84" height="84" alt="三星计算器图标">

# 三星计算器

离线 iPhone 流水账式计算器，无广告、无账号、数据仅存本机。

**中文** | [English](README_EN.md)

</div>

---

> 声明：本项目为个人原创离线计算器，与三星电子没有官方关联。

## 下载

**最新版本：`v1.2.0` · iOS（未签名 IPA）**

- [下载 SamsungCalculator-1.2.0-iOS.ipa](https://github.com/91vrvd/samsung-calculator-ios/releases/download/v1.2.0/SamsungCalculator-1.2.0-iOS.ipa) · [全部 Release](https://github.com/91vrvd/samsung-calculator-ios/releases/latest)
- 系统要求：iPhone，**iOS 16.0+**。
- 安装方式：未签名 IPA，支持 SideStore / AltStore / TrollStore / Sideloadly / ESign 侧载安装；使用免费 Apple ID 签名每 7 天需覆盖续签（请勿先卸载 App，以免丢失本机记录）。

## 功能一览

本软件是无广告、无账号、数据仅存本机的 iPhone 流水账式计算器，聚集了：**完整算式历史与四则/精确小数/负数直输/iPhone 习惯百分比计算**、**连续中文语音计算**、**毛玻璃快捷菜单（单条插入备注、分段求和、总求和、复制结果或整行、历史点按自定义粘贴与续算）**、**每条记录独立半透明底色标注与表情/图片取色小标记（随存档保留）**、**普通话语音按键播报**、**1:1 标准公制尺子**、**常用单位换算**以及**深浅色毛玻璃自适应界面**，同时支持 Xcode 与 SideStore 离线打包安装。

**v1.2.0 发布**：上线首个可下载未签名 IPA 安装包，包含连续中文语音计算、自定义历史点按粘贴与 1:1 标准公制尺子。

## 核心功能

- **流水账计算**：支持四则运算、精确小数、负数直输与符合 iPhone 习惯的百分比计算，实时保留完整算式历史。
- **毛玻璃菜单与备注**：点按记录可插入备注、分段求和、求和、复制结果或整行；历史页点按结果可继续计算。
- **颜色标注与标记**：每条记录支持独立半透明底色与表情/图片小标记（支持从图片取色），并随存档保留。
- **普通话播报与单位换算**：内置常用单位换算与语音按键播报，支持深浅色自动适配。

## 本地预览与安装到 iPhone

```bash
# 本地网页预览与测试
node build.mjs
python3 -m http.server 8765 --directory Web
node --test tests/*.test.mjs
```

- **Xcode 安装**：打开 `iOS/XiaoMingCalc.xcodeproj`，在 `XiaoMingCalc` target 的 Signing & Capabilities 选择你的 Team 后连接 iPhone 运行（免费个人签名每 7 天需覆盖续签，请勿先卸载 App 以保留数据）。
- **SideStore**：可执行 `./build-ipa.sh` 生成未签名 IPA 后由 SideStore 签名安装与续签。

## 素材与隐私说明

- `Web/sounds/` 中普通话计算器音效源自网络收集片段，原始许可范围未核实；如需商用或再分发，请自行替换为有权使用的录音。
- 全部数据仅保存于本机，仓库不含个人签名、手机数据或 IPA。

---

<p align="center">
  <a href="https://github.com/91vrvd/samsung-calculator-ios/issues">问题反馈</a> ·
  <a href="https://github.com/91vrvd">91vrvd</a>
</p>
