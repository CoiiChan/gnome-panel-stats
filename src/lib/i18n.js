// Panel Stats — tiny i18n table (System / 中文 / English).
//
// The `language` setting is 'system' | 'zh' | 'en'. 'system' resolves from the
// session locale (LANG / LC_*). Only the UI chrome (Preferences + panel menu)
// is translated; metric names (CPU/GPU/RAM/VRAM) and numbers stay universal.

import GLib from 'gi://GLib';

export const LANGS = ['system', 'zh', 'en'];

export function resolveLang(setting) {
    if (setting === 'zh' || setting === 'en')
        return setting;
    let loc = '';
    try {
        loc = (GLib.getenv('LC_ALL') || GLib.getenv('LC_MESSAGES') ||
               GLib.getenv('LANG') || '').toLowerCase();
    } catch (e) {
        // ignore
    }
    return loc.startsWith('zh') ? 'zh' : 'en';
}

const EN = {
    general: 'General',
    colors: 'Colors',
    components: 'Components',
    labelStyle: 'Label style',
    styleInline: 'Name + value (one line)',
    styleVertical: 'Pure chars (vertical)',
    styleStacked: 'Name / value (two lines)',
    display: 'Display',
    behavior: 'Behavior',
    language: 'Language',

    showCpu: 'Show CPU',
    showCpuDesc: 'Display the CPU line-chart group.',
    showGpu: 'Show GPU',
    showGpuDesc: 'Display the GPU utilization line-chart group.',
    showVram: 'Show VRAM',
    showVramDesc: 'Display the GPU memory (VRAM) bar.',
    showRam: 'Show RAM',
    showRamDesc: 'Display the RAM bar.',
    showNet: 'Show network',
    showNetDesc: 'Display the download/upload rate.',

    refreshInterval: 'Refresh interval (s)',
    graphHistory: 'Graph history (samples)',
    graphWidth: 'Graph width (px)',
    graphHeight: 'Graph height (px)',
    gpuLabel: 'GPU label',

    languageLabel: 'Language',
    langSystem: 'System',
    langZh: '中文',
    langEn: 'English',

    graphColors: 'Graph colors',
    cpuColor: 'CPU color',
    gpuColor: 'GPU color',
    vramColor: 'VRAM color',
    ramColor: 'RAM color',
    netDownColor: 'Network download color',
    netUpColor: 'Network upload color',

    moveUp: 'Move up',
    disks: 'Disk free space',
    diskShort: 'Disk',
    addDisk: 'Add disk path…',
    diskColor: 'Disk color',
    removeDisk: 'Remove',
    browse: 'Browse…',
    moveDown: 'Move down',

    menuResources: 'Resources',
    menuPreferences: 'Preferences',
    menuHelp: 'Help',
    menuQuit: 'Quit',
    quitTitle: 'Panel Stats',
    quitBody: 'Extension disabled. Re-enable with:\n  gnome-extensions enable panelstats@coiichan',
};

const ZH = {
    general: '常规',
    colors: '颜色',
    components: '组件',
    labelStyle: '标签样式',
    styleInline: '名称+数值（同行）',
    styleVertical: '纯字符（竖排）',
    styleStacked: '名称/数值（两行）',
    display: '显示',
    behavior: '行为',
    language: '语言',

    showCpu: '显示 CPU',
    showCpuDesc: '显示 CPU 折线图小组件。',
    showGpu: '显示 GPU',
    showGpuDesc: '显示 GPU 使用率折线图小组件。',
    showVram: '显示 VRAM',
    showVramDesc: '显示显存（VRAM）占用条。',
    showRam: '显示 RAM',
    showRamDesc: '显示内存（RAM）占用条。',
    showNet: '显示网络',
    showNetDesc: '显示上传/下载速率。',

    refreshInterval: '刷新间隔（秒）',
    graphHistory: '折线历史（采样数）',
    graphWidth: '折线宽度（像素）',
    graphHeight: '折线高度（像素）',
    gpuLabel: 'GPU 标签',

    languageLabel: '语言',
    langSystem: '跟随系统',
    langZh: '中文',
    langEn: 'English',

    graphColors: '图表颜色',
    cpuColor: 'CPU 颜色',
    gpuColor: 'GPU 颜色',
    vramColor: 'VRAM 颜色',
    ramColor: '内存颜色',
    netDownColor: '下载速率颜色',
    netUpColor: '上传速率颜色',

    moveUp: '上移',
    disks: '磁盘剩余空间监控',
    diskShort: '磁盘',
    addDisk: '添加磁盘路径…',
    diskColor: '磁盘颜色',
    removeDisk: '移除',
    browse: '选择…',
    moveDown: '下移',

    menuResources: '资源监视器',
    menuPreferences: '首选项',
    menuHelp: '帮助',
    menuQuit: '退出',
    quitTitle: 'Panel Stats',
    quitBody: '扩展已退出。重新启用：\n  gnome-extensions enable panelstats@coiichan',
};

export function getStrings(lang) {
    return lang === 'zh' ? ZH : EN;
}
