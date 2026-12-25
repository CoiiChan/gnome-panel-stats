# Panel Stats

**把 macOS「stats」风格的系统监视器搬到 Ubuntu / GNOME 顶栏**：CPU、GPU 实时折线图，显存/内存占用条，上下行网速——小巧、直观、颜色可自定义。

![预览](docs/preview.png)

---

## 需要

- **GNOME Shell 45 – 50**（Ubuntu 22.04 / 24.04 / 26.04、Fedora、Arch 等均可；Wayland / X11 都支持）。
- 无需额外依赖。GPU 使用率会自动读取 `nvidia-smi`（NVIDIA）或 `sysfs`（AMD）。

---

## 安装

### 方式一：让 AI 助手一句话安装（推荐）

把这句话发给你的 AI 助手：

> **帮我安装 GitHub 项目 https://github.com/CoiiChan/gnome-panel-stats**

助手会自动克隆并运行安装脚本，帮你装好扩展、生成图标并创建启动项。

### 方式二：手动安装

```bash
git clone https://github.com/CoiiChan/gnome-panel-stats.git
cd gnome-panel-stats
./install.sh
```

`install.sh` 会自动完成三件事：

1. 安装 GNOME 扩展；
2. 生成应用图标；
3. 在**应用菜单**创建名为 **Panel Stats** 的启动图标。

> ⚠️ 首次安装后请**注销并重新登录一次**（Wayland 下新扩展需要重新登录才会出现在顶栏）。之后就不用了。

---

## 打开 / 使用

登录后，监视器会**自动出现在屏幕右上角顶栏**：

`↓网速 ↑网速 · CPU 折线 · 内存条 · GPU 折线 · 显存条`

- **点一下小组件** → 弹出菜单：上半部分列出各指标实时值（磁盘项显示**别名 + 已用/总容量**，如 `固态: 893GB/1.3TB`），下半部分 **资源监视器 / 首选项 / 帮助 / 退出**。
- **改外观**：点「首选项」→「组件」标签：开关每个组件、调整显示顺序、选择标签样式（竖排纯字符 / 名称+数值两行 / 同行）、自定义颜色、切换语言（中文 / English / 跟随系统）。
- **添加磁盘监控**：「组件」标签 → 磁盘已用空间监控 里点 **＋** 输入或选择路径（如 `/mnt/nvme`、U 盘路径）；可加多个，点 **－** 移除。默认不监控任何磁盘。
- **退出**：菜单里点「退出」。
- **退出后重新打开**：打开应用菜单（按 `Super` / `⊞`）→ 搜索 **“Panel Stats”** → 点图标即可。图标会自动重新启用扩展并打开设置窗口，顶栏小组件随即回来。
  - 也可用命令：`gnome-extensions enable panelstats@coiichan`

---

## 功能一览

- **CPU / GPU**：实时折线图，颜色可自定义。
- **内存 / 显存**：占用进度条。
- **网络**：上下行速率（自动识别默认网卡）。
- **磁盘已用空间监控**：可添加多个路径（如 `/mnt/nvme`、U 盘挂载点），显示已用空间百分比折线图；路径不存在/热拔插/网络盘（Samba）做了防错，不会卡住或报错。
- **高度可定制**：组件开关、显示顺序、标签样式、颜色、语言。
- **中英双语**，默认跟随系统语言。

---

- **低开销**：CPU/内存/网络读 `/proc`、磁盘 `statvfs` 均为微秒级；GPU/显存 `nvidia-smi` 约每 4 秒、磁盘约每 5 秒采样一次，其余跟随刷新间隔（默认 2 秒）。

## 卸载

```bash
gnome-extensions uninstall panelstats@coiichan
rm -f ~/.local/share/applications/panel-stats.desktop
```

---

## 许可证

[Apache-2.0](LICENSE)。
