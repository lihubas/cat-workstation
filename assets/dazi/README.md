# 桌面搭子（照搬搜狗输入法「桌面搭子」）

本目录是搜狗桌宠页面的**完整本地化副本**。原版依赖的 `sgpet-1.4.7.js`
（会连接 `h5api.sginput.qq.com` / `account.sogou.com` 做账号校验与上报）已被
`sgpet-local.js` 替换为纯本地实现。除 `index.html` 里的两行引用外，
**业务代码一行未改**。

## 目录结构

```
assets/dazi/
├── index.html                      原版页面（改了两行：删 FontAwesome CDN、换本地 SDK）
├── sgpet-local.js                  ★ 自写的本地 SDK 垫片（替代官方 SDK）
├── main.css                        原版样式（宠物容器、气泡、图标、关键帧动画）
├── pomodoro.css / pomodoro.js      原版番茄钟（未改动）
├── init_config.json                原版配置（气泡文案、动作列表、未活跃提示）
└── build/client/pc-pet/
    ├── pages/                      原版 9 个业务模块（未改动）
    │   ├── common.js               全局变量：petState 状态机、chaseInfo、DOM 引用
    │   ├── utils.js                工具函数
    │   ├── config.js               配置读取 / 动态 keyframes 注入
    │   ├── ui.js                   气泡、图标、任务进度、成就展示、右键菜单回调
    │   ├── animation.js            行走/下落/受伤/追逐的 CSS 动画驱动
    │   ├── interactive.js          无互动降级（30min / 1h / 3h 三阶段）
    │   ├── events.js               ★ 全部事件绑定与 interact 状态机
    │   ├── chase.js                追逐鼠标游戏
    │   └── main.js                 启动入口
    └── assets/                     77 张 PNG（每张 400×400 单帧）35MB
```

## 关键技术事实（看代码前先读这段）

1. **不是逐帧序列动画**。`pet_*.png` 每张都是 400×400 的**单帧**，显示时缩到
   120×120。"动"完全靠 CSS：
   - 位移走 `@keyframes pet-move`：`translateX(calc(100vw - 174px))` → `translateX(-54px)`
   - 朝向靠 `scaleX(±1)`
   - 状态切换 = 换 `petImg.src`（`pet_still` / `pet_animation` / `pet_chase` /……）

2. **页面必须跑在全屏窗口里**。`common.js` 里
   `move_right_X = window.innerWidth - 174`、`mainDiv.style.transform = translate(x, y)`
   都假设窗口等于屏幕。塞进 120×134 的小窗会全部失效。

3. **`hasSet` 是总开关**。`events.js` 里几十处 `if (hasSet === 0) return;`，
   初始值 -1，只有收到 `inited` / `hasSetReady` 且 `petInfo.has_set !== 0` 才放开。
   垫片在页面 `load` 之后 60ms 派发这两个事件——**早于此时派发会丢**，
   因为监听器在 `main.js` 顶层才挂上。

## 状态机（`handleInfo.petState`）

| 值 | 含义 | 进入条件 | 退出条件 |
|---|---|---|---|
| 0 | 行走 | `back2Normal()` + `settingState===1` | 鼠标进入 / 拖拽 / 无互动超时 |
| 1 | 互动中（空格/回车彩蛋） | 键盘 32 / 13 | 2 秒后 `back2Normal()` |
| 2 | 被按下 | `mousedown` 命中 `#pet_img` | 移动 >20px 转 3；松开转 0/5 |
| 3 | 拖拽中 | `mousemove` 位移 >20px | `mouseup` → 4 |
| 4 | 下落 | `back2Down()` | 落地动画结束 |
| 5 | 静止（悬停） | 鼠标在宠物上 `enterApp()` | 鼠标离开 `leaveApp()` |
| 7 | 追逐鼠标 | `readyChase()` | 抓到 / 右键 / 左键 |
| 8 | 摔疼 | 落差过大 | 1.6s 后恢复 |
| 10 | 睡觉 | 13–14 点 / 7–8 点（`isSleep()`） | 离开时段 |
| 11 | 成就展示 | 30 分钟随机检查 | 自动结束 |

## 垫片与原 SDK 的接口映射

| 原版调用点 | 官方 SDK 行为 | 本地垫片实现 |
|---|---|---|
| `sgpet.createApp({attach,zIndex})` | 创建 CEF 侧容器 | 建事件总线 + 注入菜单样式，`load` 后派发 `inited` |
| `sgpet.actions.RIGHT_PANEL` | 宿主弹原生右键菜单 | 自绘 HTML 菜单（8 项），见 `showMenu()` |
| `sgpet.actions.CHAT` | 宿主打开搜狗 AI 聊天面板 | 本地精简聊天（规则回复），见 `openChat()` |
| `sgpet.actions.PET_INFO` | 宿主打开宠物档案 | 本地状态面板，见 `openInfo()` |
| `sgpet.storage.get/set` | 宿主 KV 存储 | `localStorage`（异步包装，签名一致） |
| `app.event.on('inited')` | 登录完成回传 `{userInfo, petInfo}` | `load` 后 60ms 派发，`has_set: 1` |
| `app.event.on('settingChange')` | 用户改「走动/静止」设置 | 菜单切换时派发 `{runRange: 1|2}` |
| `app.event.on('keyboard')` | 输入法驱动全局键盘 | 窗口内 `keydown`（见「已知差异」） |
| `app.event.on('panelOpen/Close')` | 宿主面板开关通知 | 菜单/面板开关时派发 |
| `app.addIntimateVal({action_id})` | 上报爱心值 | 本地累加并回派事件 |
| `app.trigger/close/openPetMall` | 宿主能力 | 本地等价实现 |

## 与 Electron 主进程的契约（`dazi-preload.js`）

| 方法 | 作用 |
|---|---|
| `setClickable(bool)` | `setIgnoreMouseEvents(!bool, {forward:!bool})`，实现「鼠标在宠物上才挡点击」 |
| `getCursor()` | `screen.getCursorScreenPoint()` 减去窗口原点，得到页面坐标 |
| `getScreen()` | 主显示器工作区 |
| `hide()` / `quit()` | 藏起 / 销毁这只搭子 |

**穿透的判定逻辑在垫片里**（`syncHit`），要点：

- 页面 `mousemove` 与主进程轮询**互斥**：页面事件健在时（400ms 内收到过），
  轮询直接跳过。两源同时生效会因坐标不同源导致命中判定来回翻转。
- **连续两次判定一致才切换**（去抖）。宠物走动时矩形会扫过鼠标，
  单帧误判会造成「走→停→走」的高频抽搐。


## 命中判定 / 穿透开关（最容易踩坑的地方）

`sgpet-local.js` 的 `isOverInteractive()` 决定"鼠标此刻是否压在可点区域"，
`syncHit()` 据此开关 `setIgnoreMouseEvents`。这里有四个必须记住的约束：

| # | 约束 | 不这么做会怎样 |
|---|---|---|
| 1 | **拖拽/按下/动作中（petState 1/2/3）无条件可点击** | 窗口中途穿透，`mousemove`/`mouseup` 全丢 → 拖不动、松手不落地 |
| 2 | **图标显示期间用 7 个图标的整体包围盒判定** | 图标和宠物之间有间隙，鼠标滑过去就被判"离开"，`hideIcon` 立刻收走 → "图标闪一下就没，点不到" |
| 3 | **待办面板按 `.active` 判定，不能按元素存在判定** | 原版 `hideTodoList()` 只摘 class 不删节点，按存在判定会让**整屏永久可点击**（桌面点不动） |
| 4 | **页面 `mousemove` 与主进程轮询必须互斥（400ms）** | 两个坐标源不一致时命中判定来回翻转，宠物在"走/停"间抽搐 |

另有 300ms 的**图标看门狗**：原版每次执行动作都会 `hideIcon()`，
此时 `_over` 不变 → `enterApp` 不会重跑 → 图标再也不出现。
看门狗在"鼠标仍压在宠物上 + 无面板 + 待机态"时自动重摊，不用把鼠标移开再移回。

## 七个交互图标的能力（全部实测通过）

| 图标 | 点击后 | 依赖 |
|---|---|---|
| eat | `pet_eat.png` + 3s 后气泡（偶尔触发**成就展示 state 11**） | 原版 else 分支 |
| drink | `pet_drink.png` + 气泡 | 同上 |
| play | `pet_play.png` + 气泡 | 同上 |
| todo | 打开待办清单面板（`showTodoList`） | 原版本地 DOM |
| learn | 打开番茄钟 240×240（`showPomodoro`） | 原版 pomodoro.js |
| chat | 本地聊天面板（规则回复） | 垫片 `trigger(CHAT)` |
| info | 宠物档案面板（状态/爱心值/模式） | 垫片 `trigger(PET_INFO)` |

## 从原版"补接"的三类交互

`init_config.json` 里这三组文案**原版代码零调用**（grep 确认），本实现按设计意图补齐：

| 配置 | 原状态 | 现在的行为 |
|---|---|---|
| `petClickPop` + `petCallActivePop.list` | 配好了没接 | **点击宠物本体** → `pet_pet_dog.png` 摸头姿态 + 随机一句撒娇文案 |
| `petHoverPop` | 配好了没接 | **首次悬停** → 弹一句（每会话一次，避免反复打扰） |
| `otherInfo.morning` | 配好了没接 | **上午启动** → 早间问候 |

## 兼容补丁（不改原版文件）

原版每个图标的 `onclick` 第一行是：

```js
rootDiv.removeChild(document.getElementById('iconmsg' + action));
```

而 `iconmsg` 只在 `mouseenter` 时才创建。没有鼠标进入就点击（触摸、脚本触发、
快速点击）时会传 `null` 给 `removeChild`，抛 `TypeError` 把整个 `onclick` 打断。
垫片给 `rootDiv.removeChild` 包了一层判空，不改原版任何文件。


## 工作台入口：作为图标环的第 8 个成员

搭子悬停时会在宠物上方摊开一圈功能图标。工作台是这个环的一员，不是浮在外面的独立按钮。

### 放置位置

原版 7 个图标是**上半椭圆均分**（中心约 `(78,80)`，rx≈76 / ry≈79，相邻 30°，
40px 的图标刚好不重叠）。直接塞第 8 个会挤成 26°，所以把椭圆放大到
**rx=95 / ry=85 后 8 点均分**（相邻≈39px）：

```
                  play      todo
              drink            learn
          eat                      chat
   workspace                          info
                    （宠物）
```

- **工作台落在最左端**，与最右端的 `info` 完全对称，视觉重心平衡
- 尺寸、白底、描边、hover 缩放（`scale(1.2)`）与其余 7 个**完全一致**
- 图标资源：`pet_btn_workspace.png`（96×96，白圆 + 橙色四宫格，与其它手绘图标同规格）
- 位置在 `sgpet-local.js` 的 `RING8` 常量里，改一行就能挪

### 触发后的交互

1. 点击 → 图标环立即收起（原版 `hideIcon()`），宠物回到静止态
2. 主进程收到 `dazi:openWorkspace`，把工作台窗口 `show()` + `focus()` + 置顶
3. 渲染器收到 `ws:expand` → `setExpanded(true)`，窗口按底边中点锚定扩到 432×760
4. 搭子窗口同步切回穿透（`setIgnoreMouseEvents(true, {forward:true})`），
   避免它的全屏窗盖住刚展开的面板

### 展示方式与界面衔接

工作台是**独立的 432×760 面板窗口**，不是塞进搭子页面里的 iframe——两者分工明确：

| | 桌面搭子 | 工作台 |
|---|---|---|
| 窗口 | 全屏透明穿透窗 | 432×760 圆角面板 |
| 层级 | `floating` | `screen-saver`（始终压在搭子之上） |
| 职责 | 形象、走动、图标环入口 | 任务、统计、报表、设置 |

面板展开后统计卡、记一表单、筛选、底部工具栏完整铺开；
搭子继续在面板之外走它的路，互不干扰。收起面板就回到工作台入口按钮。

### 兜底入口（三条，任选其一）

1. **搭子右键菜单**第一项就是「打开工作台」
2. **系统托盘**左键单击 / 菜单「打开工作台」，直接唤起并展开面板
3. 无 Electron 宿主（浏览器预览）时，点击图标会 `window.open('index.html')`

### 折叠窗不再常驻桌面

原先折叠态那个白圆「工作台」按钮已移除——和图标环入口重复。
工作台窗口改为 `show: false` 创建，平时隐藏：

- 有提醒时（下班 / 截图结果）由 `toast()` 临时 `showInactive()` 浮出气泡，气泡淡出后再 `hide()`
- 靠 `backgroundThrottling: false` 保证隐藏期间定时器照常跑（否则下班提醒、就寝判断会失灵）
- 托盘 / 搭子图标环 / 搭子右键菜单 三条路径都能把它唤回来

## 待办清单面板：跟随宠物（不再固定屏幕正中）

原版 `.todo_modal` 是 `position: fixed; top:50%; left:50%; transform: translate(-50%,-50%)`，
永远钉在屏幕正中——宠物在最右侧走动，清单却飘在屏幕中央，与宠物完全脱节。

现在改为锚定在宠物正上方并跟随：

| 规则 | 取值 |
|---|---|
| 水平 | 与宠物本体（`#pet_img`，120×120）中心对齐；超出视口时自动夹住（左右各留 8px） |
| 垂直 | 优先放在宠物上方，与本体留 **10px** 间隙（不遮挡本体）；上方放不下才翻到下方 |
| 跟随 | 每 80ms 采样一次宠物位置，配合 CSS `transition: left/top .3s` 平滑追随 |
| 首次落位 | 关闭过渡后直接落位，避免面板从屏幕中间滑过去 |
| 遮罩 | 全屏黑色蒙层改为**完全透明**——它会把宠物一起压暗；仍保留"点空白处关闭" |

### 两个必须保持的约束

1. **必须保留祖先的 `transform`**。`.todo_close_btn` 是 `position: fixed`，
   正是靠祖先的 transform 才能锚在面板右上角；一旦去掉 transform，
   关闭按钮会飞到屏幕角落。
2. **定位写的是"中心点"**（因为 CSS 用 `translate(-50%,-50%)`），不是左上角。

### 一个连带修掉的问题

待办面板打开时，`isOverInteractive()` 会把**整屏**都判为可点击（"点空白处关闭"依赖这一点），
于是任意一次轮询都会 `hit = true → enterApp() → showIcon()`，把 8 个图标重新摊在面板上
（实测打开后 1.2s 必然复现）。现在 `syncHit()` 在面板打开期间只维持可点击，
不驱动悬停状态机，并把命中状态复位；面板关闭时再复位一次 `_over`，
鼠标若仍停在宠物上会立刻重新进入悬停态。

打开面板的同时也会立即 `hideIcon()`（原版 todo 分支只调 `interactiveTimeout()` 延时收，
期间图标会散在面板下沿）。

调试：控制台执行 `__daziTodoDebug()` 可看到 `followTimer / lastPos / inlineLeft / inlineTop`。

## 拖拽与落地（两个必读的坑）

原版 `document.onmouseup` 在 `petState === 3` 时会调 `back2Down(transx, transy)`：
换 `pet_down.png` → 播 `pet-move-down` 从天而降 → 落差 >100px 再播 `pet_hurt`。
这套逻辑有两个致命缺陷，都会在真实使用中暴露：

### 坑 1：松手瞬间"又冒出一张图"

`pet_down.png` / `pet_hurt.png` 是躺倒姿势，松手瞬间画面会突然变成躺倒再下落，
看起来就是"多冒出来一张图"。更糟的是 `transx/transy` **只在 `petState==3` 的 mousemove 里写过**，
拖拽没真正进入 state 3 时它们是 0 或上一次的陈旧值 → 下落动画从错误位置开始，宠物会瞬移。

### 坑 2：拖完就"卡着不动"

`pet-move-down` 是 `iteration-count:1 + fill-mode:forwards` 的一次性动画。
只要中途被 `leaveApp → back2Normal → playMove()` 打断——
而 **`playMove()` 只改图片和 `animation-play-state`，从不碰 `animationName`**——
`animationName` 就永远停在下落关键帧上，宠物定在落点、显示走路图、却再也不动。

### 现在的做法（`sgpet-local.js` 7.6d 段）

| 处理 | 说明 |
|---|---|
| 坐标兜底 | `startX/startY` 非有限值时，从 `getBoundingClientRect()` 与当前 `transform` 反推，并夹进 `[move_left_X, move_right_X]` |
| 不播下落/受伤 | 完全绕过 `back2Down` 原逻辑：不换 `pet_down`、不播 `pet-move-down`、不进 `pet_hurt` |
| 停在落点 | 把"新基线"写进 inline `bottom`（抬升量 = 落差），行走关键帧只动 `translateX`，所以高度会一直保留 |
| 立即恢复行走 | `petState = 0` → `back2Move(startX, '50.5265s', null, 'pet-move')`，负延时保证从当前位置接着走，不跳 |
| `back2Move` / `playMove` 包一层 | 之后统一 `resumeWalk()`：清掉残留的一次性 `animationName`、把 `animation-play-state` 拉回 `running` |
| 600ms 看门狗 | `petState === 0`（该走）却 `animationName` 不是 `pet-move` 或 play-state 不是 running → 修回来 |
| 拖拽起手归一化 | 抬升用 `bottom` 表示，而原版 `transy = rect.top - move_init_Y + disy` 已经含了抬升；`readyStruggle` 时先把 `bottom` 归零，避免第二次拖拽重复叠加导致跳变 |

另外 `syncHit()` 在 `petState` 为 **2/3/4**（按下/拖拽/落地）时直接返回：
只维持窗口可点击，绝不驱动悬停状态机。否则拖拽的第一次 mousemove 会走
`hit=true → enterApp() → petState=5`，把原版 `petState==2 → 3` 的分支彻底挡住，表现为"拖不动"。

调试：`__daziResumeWalk()` 可手动触发一次行走修复。

## 破图守卫：为什么屏幕上会出现「pet_pet_dog.png」的字样

原版把 400×400 的 APNG 直接塞进 120×120 的 `<img>`，每次切图都要 fetch + 解码 1~2MB。
某些机器/显卡上解码会失败，Chromium 就会把这张图渲染成
**「破图图标 + 文件名文字」**（`pet_pet_dog.png` 会被省略成 `pet_pet_…`）。
如果失败的是主图，屏幕上就"多出"一张带文字的破图。

触发点正好是 **mouseup**：`pokePet()` 在点击/松手时会切到 `pet_pet_dog.png` 做摸头姿态。

### 三层兜底（`sgpet-local.js` 7.6e）

| 层 | 做法 |
|---|---|
| ① 不再切那张图 | 点击反馈保留（气泡 + 好感度），去掉 `changeMainImg('pet_dog')` |
| ② 全局破图守卫 | 捕获阶段监听 `error`：任何 `<img>` 失败立刻 `visibility:hidden`，绝不参与绘制 |
| ③ 主图自动回退 | `#pet_img` 失败时自动换成 `pet_still.png`（只回退一次，避免死循环） |

实测：把主图强行指向不存在的 `pet_pet_xxx.png`，600ms 后自动变成 `pet_still.png`
（`naturalWidth = 400`），画面上只有一只正常宠物，没有任何破图与文字。

### 顺带：透明窗残影

Windows 下透明无边框窗在内容整体换位后，旧位置偶尔会残留像素，
看起来像"多出一只宠物"。落地后连续调用三次 `dazi:repaint`
（`webContents.invalidate()` + 重申透明背景）把它抹掉。

## 已知差异（无法等价，如实标注）

1. **全局键盘**：搜狗靠输入法驱动拿到系统级按键，Electron 没有这个权限。
   现在只监听窗口内 `keydown`，而全屏穿透窗通常不聚焦，
   所以空格/回车彩蛋实际很少触发。功能保留，可用性受限。
2. **聊天 / 档案 / 商城**：原版由搜狗宿主渲染真实业务页（含账号体系）。
   本地版是精简替代，不具备联网 AI 能力。
3. **右键菜单**：原版由 CEF 宿主绘制原生菜单，这里是网页自绘，外观不保证 100% 一致。
4. **多显示器**：只覆盖主显示器工作区。

## 如何运行

由主进程 `main.js` 的 `createDaziWindow()` 自动创建（默认开启）：

```bash
# 正常启动（工作台 + 桌面搭子两个窗口）
./启动猫猫工作站.bat
```

关闭搭子：折叠态入口卡片**右键 → 收起桌面搭子**。
重新召唤：同一菜单 → 召唤桌面搭子。

窗口参数（`main.js`）：
- 全屏工作区尺寸、`transparent: true`、`backgroundColor: '#00000000'`
- `setAlwaysOnTop(true, 'floating')` —— 层级低于工作台的 `screen-saver`
- 默认 `setIgnoreMouseEvents(true, { forward: true })`

## 版本说明

- 资源与业务代码来自本机安装的搜狗输入法 16.10.0 的桌宠包
  （`C:\ProgramData\SogouInput\pet\petpkg\*.zip`），仅个人本机使用。
- 官方 SDK `sgpet-1.4.7.js` **未使用**：它会联网校验搜狗账号并上报数据。
- 原版还有一个缺失资源 `pet_catched.png`（代码引用但包内没有），
  追逐游戏抓到鼠标时会 404——这是原版本身的问题，未修改。
