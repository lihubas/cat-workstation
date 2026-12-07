// UI 元素显示和隐藏模块

// 任务列表数据
const todoTasks = [
    { id: 'play_5', text: '一天玩耍5次--掉落彩蛋1', target: 5, current: 0, type: 'play' },
    { id: 'chat_1', text: '聊天一次--掉落彩蛋2', target: 1, current: 0, type: 'chat' },
    { id: 'chat_3', text: '一天聊天3次--掉落彩蛋3', target: 3, current: 0, type: 'chat' },
    { id: 'feed_3', text: '一天投喂3次--掉落彩蛋4', target: 3, current: 0, type: 'feed' },
    { id: 'focus_30', text: '上课-专注30min--掉落彩蛋5', target: 30, current: 0, type: 'focus', isTime: true },
    { id: 'focus_60', text: '上课-专注1h--掉落彩蛋6', target: 60, current: 0, type: 'focus', isTime: true }
];

// 待播放的成就队列
let pendingAchievements = [];
window.pomodoroOpen = false; // 初始化番茄钟状态标记

/**
 * 检查并播放待处理的成就
 */
function checkPendingAchievements() {
    console.log('[Achievement] checkPendingAchievements 被调用, 当前队列:', JSON.stringify(pendingAchievements));
    if (pendingAchievements.length > 0) {
        const nextIndex = pendingAchievements.shift();
        console.log('[Achievement] 准备播放队列中的成就, 索引:', nextIndex);
        showSpecialImage(nextIndex);
    } else {
        console.log('[Achievement] 队列为空，无需处理');
    }
}

/**
 * 初始化并加载任务进度
 */
async function initTodoProgress() {
    try {
        console.log('[Todo] initTodoProgress 开始');
        const savedProgress = await window.sgpet.storage.get("todoProgress");
        console.log('[Todo] 读取到 savedProgress =', savedProgress);
        if (savedProgress) {
            const progress = JSON.parse(savedProgress);
            const today = new Date().toDateString();
            console.log('[Todo] progress.date =', progress.date, 'today =', today);
            if (progress.date !== today) {
                console.log('[Todo] 非当天数据，执行重置');
                await resetTodoProgress();
            } else {
                todoTasks.forEach(task => {
                    if (progress[task.id] !== undefined) {
                        task.current = progress[task.id];
                        console.log('[Todo] 加载任务进度:', task.id, '=>', task.current, '/', task.target);
                    }
                });
            }
        } else {
            console.log('[Todo] 无保存记录，执行重置');
            await resetTodoProgress();
        }
    } catch (e) {
        console.error('[Todo] 读取保存进度失败:', e);
        await resetTodoProgress();
    }
}

/**
 * 重置任务进度
 */
async function resetTodoProgress() {
    const today = new Date().toDateString();
    const initialProgress = { date: today };
    todoTasks.forEach(task => {
        task.current = 0;
        initialProgress[task.id] = 0;
    });
    console.log('[Todo] 重置任务进度为:', initialProgress);
    await window.sgpet.storage.set("todoProgress", JSON.stringify(initialProgress));
    console.log('[Todo] 重置任务进度已保存');
}

/**
 * 更新任务进度
 * @param {string} type - 任务类型 (play, chat, feed, focus)
 * @param {number} value - 增加的值
 */
function updateTodoProgress(type, value = 1) {
    console.log(`[Todo] 开始更新进度: 类型=${type}, 增加值=${value}`);
    let completedIndices = [];
    todoTasks.forEach((task, index) => {
        if (task.type === type) {
            const wasCompleted = task.current >= task.target;
            const oldProgress = task.current;
            task.current += value;
            if (task.current > task.target) task.current = task.target;

            console.log(`[Todo] 任务ID=${task.id}, 进度变化: ${oldProgress} -> ${task.current}, 目标=${task.target}, 之前是否完成: ${wasCompleted}`);

            // 检查是否刚刚完成
            if (!wasCompleted && task.current >= task.target) {
                console.log(`[Todo] 任务解锁成功! 索引=${index}, ID=${task.id}`);
                if (!completedIndices.includes(index)) completedIndices.push(index);
            }
        }
    });

    // 针对专注任务的特殊处理：如果同时触发了 4 和 5，只保留 5 (1h 奖励)
    if (type === 'focus' && completedIndices.includes(5) && completedIndices.includes(4)) {
        console.log('[Todo] 同时触发了30min和1h成就，优先展示1h成就');
        completedIndices = completedIndices.filter(idx => idx !== 4);
    }

    if (completedIndices.length > 0) {
        console.log(`[Todo] 检测到 ${completedIndices.length} 个新完成的任务，准备处理成就:`, completedIndices);
        try {
            completedIndices.forEach(idx => {
                console.log(`[Todo] 处理索引 ${idx}, window.pomodoroOpen=${window.pomodoroOpen}`);
                if (window.pomodoroOpen) {
                    if (!pendingAchievements.includes(idx)) {
                        console.log(`[Todo] 番茄钟开启中，将成就索引 ${idx} 加入队列`);
                        pendingAchievements.push(idx);
                    } else {
                        console.log(`[Todo] 成就索引 ${idx} 已在队列中，跳过`);
                    }
                    console.log(`[Todo] 当前队列内容:`, JSON.stringify(pendingAchievements));
                } else {
                    console.log(`[Todo] 番茄钟未开启，直接展示成就 ${idx}`);
                    showSpecialImage(idx);
                }
            });
        } catch (e) {
            console.error('[Todo] 成就展示处理失败:', e);
        }
    } else {
        console.log(`[Todo] 没有新完成的任务 (可能是因为已经完成过，或者未达到目标)`);
    }

    // 保存进度
    const progress = { date: new Date().toDateString() };
    todoTasks.forEach(task => {
        progress[task.id] = task.current;
    });
    window.sgpet.storage.set("todoProgress", JSON.stringify(progress)).catch(err => {
        console.error('[Todo] 保存进度失败:', err);
    });
}

/**
 * 展示特殊成就图片
 * @param {number} index - 任务索引 (0-5)
 * @param {boolean} isRandom - 是否是每30分钟的随机展示
 */
let specialImageTimeout = null;

function showSpecialImage(index, isRandom = false) {
    if (index < 0 || index >= 6) {
        console.error(`[Achievement] 无效的索引: ${index}`);
        return;
    }

    inPet = false;
    console.log(`[Achievement] showSpecialImage 被调用: index=${index}, isRandom=${isRandom}`);
    console.log(`[Achievement] 当前 petState=${handleInfo.petState}, inPet=${inPet}, settingState=${settingState}`);
    if (pet) console.log(`[Achievement] #pet display: ${pet.style.display}`);
    if (mainDiv) console.log(`[Achievement] #main_div height: ${mainDiv.style.height}, animation: ${mainDiv.style.animationPlayState}`);
    console.trace('[Achievement] 调用栈');

    // 清除之前的定时器
    if (specialImageTimeout) {
        console.log('[Achievement] 清除之前的 specialImageTimeout');
        clearTimeout(specialImageTimeout);
    }

    // 记录进入特殊状态前的状态
    const prevState = handleInfo.petState;

    // 设置为特殊状态 11，防止其他动画干扰
    handleInfo.petState = 11;
    console.log(`[Achievement] 设置 petState = 11, 原状态 = ${prevState}`);

    // 确保宠物容器可见
    if (pet && pet.style.display === 'none') {
        console.log('[Achievement] 强制显示被隐藏的宠物容器');
        pet.style.display = 'block';
    }

    // 停止移动并记录
    console.log('[Achievement] 准备切换到成就展示，暂停动画');
    mainDiv.style.animationPlayState = 'paused';

    // 强制更新图片，并添加错误监听
    // 兼容拼写：如果存在 special 文件夹，则尝试加载
    const imgSrc = img_prefix_src + `special/pet_special_${index + 1}.png`;
    const fallbackSrc = img_prefix_src + `special/pet_specail_${index + 1}.png`;

    console.log(`[Achievement] 尝试切换图片到: ${imgSrc}`);

    // 预加载并检查
    const tempImg = new Image();
    tempImg.onload = function() {
        console.log(`[Achievement] 成功加载 preferred 拼写: ${imgSrc}`);
        petImg.src = imgSrc;
    };
    tempImg.onerror = function() {
        console.warn(`[Achievement] 加载 preferred 拼写失败，尝试 fallback: ${fallbackSrc}`);
        petImg.src = fallbackSrc;
    };
    tempImg.src = imgSrc;

    // 3秒后恢复
    specialImageTimeout = setTimeout(() => {
        console.log('[Achievement] 3秒展示时间到，开始恢复逻辑');
        // 如果当前还是 11，才恢复（可能中途被其他逻辑修改了，虽然我们加了保护，但以防万一）
        if (handleInfo.petState === 11) {
            handleInfo.petState = 0; // 恢复到正常状态
            console.log('[Achievement] 恢复 petState = 0');

            // 恢复移动或之前的状态
            if (inPet) {
                console.log('[Achievement] 处于 inPet 状态，调用 enterApp()');
                enterApp();
            } else {
                console.log('[Achievement] 不在 inPet 状态，调用 back2Normal()');
                back2Normal();
            }
        } else {
            console.warn(`[Achievement] 恢复时发现 petState 已变为 ${handleInfo.petState}，放弃自动恢复`);
        }
        specialImageTimeout = null;
        // 检查是否有下一个待播放的成就
        checkPendingAchievements();
    }, 3000);
}

/**
 * 启动每30分钟随机展示已解锁图片的定时器
 */
function startRandomSpecialDisplay() {
    console.log('[Achievement] 启动30分钟随机展示定时器');
    setInterval(() => {
        console.log('[Achievement] 30分钟检查一次,petState:', handleInfo.petState, 'inPet:', inPet, 'pomodoroOpen:', pomodoroOpen);
        // 如果菜单正在展示或番茄钟页面打开，不展示动画
        if ((handleInfo.petState == 0 || handleInfo.petstate == 5) && !inPet && !pomodoroOpen) {
            console.log('[Achievement] 宠物状态正常，检查任务完成的任务');
            const completedIndices = [];
            todoTasks.forEach((task, index) => {
                if (task.current >= task.target) {
                    completedIndices.push(index);
                }
            });

            if (completedIndices.length > 0) {
                const randomIndex = completedIndices[Math.floor(Math.random() * completedIndices.length)];
                showSpecialImage(randomIndex, true);
            }
        } else {
            console.log('[Achievement] ，忽略随机展示,petState:', handleInfo.petState);
        }
    }, 30 * 60 * 1000); // 30分钟
}

// 任务列表布局配置 (基于 dist/index.html 的绝对坐标)
const todoLayout = [
    { some: { left: 50, top: 95 }, all: { left: 50, top: 96 }, num: { left: 231, top: 95 }, den: { left: 246, top: 95 } },
    { some: { left: 50, top: 124 }, all: { left: 50, top: 124 }, num: { left: 211, top: 124 }, den: { left: 225, top: 124 } },
    { some: { left: 50, top: 150 }, all: { left: 49, top: 152 }, num: { left: 232, top: 153 }, den: { left: 246, top: 153 } },
    { some: { left: 50, top: 180 }, all: { left: 50, top: 182 }, num: { left: 233, top: 180 }, den: { left: 247, top: 180 } },
    { some: { left: 49, top: 210 }, all: { left: 49, top: 212 }, num: null, den: null },
    { some: { left: 50, top: 237 }, all: { left: 50, top: 240 }, num: null, den: null }
];

/**
 * 显示任务列表页面
 */
function showTodoList() {
    let mask = document.getElementById('todoMask');
    if (!mask) {
        mask = document.createElement('div');
        mask.id = 'todoMask';
        mask.className = 'todo_mask';
        mask.onclick = hideTodoList;
        document.body.appendChild(mask);
    }

    let modal = document.getElementById('todoModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'todoModal';
        modal.className = 'todo_modal';
        document.body.appendChild(modal);
    }

    // 构建内容
    let html = `<img class="todo_close_btn" src="./build/client/pc-pet/assets/close_btn.png" onclick="hideTodoList()">`;

    todoTasks.forEach((task, index) => {
        const layout = todoLayout[index];
        if (!layout) return;

        const isCompleted = task.current >= task.target;
        const isPartial = task.current > 0; // 只要有进度就是 partial，即使已完成也需要 some.png 作为底图

        // 1. 状态图标 (some.png/all.png)
        let statusHtml = '';
        if (isPartial || isCompleted) {
            // 只要开始了，就显示 some.png
            statusHtml += `
                <div class="todo_status_icon" style="left: ${layout.some.left}px; top: ${layout.some.top}px;">
                    <img class="some_img" src="./build/client/pc-pet/assets/todo/choose/some.png">
                </div>
            `;

            // 如果完成了，叠加 all.png
            if (isCompleted) {
                statusHtml += `
                    <div class="todo_status_icon" style="left: ${layout.all.left}px; top: ${layout.all.top}px;">
                        <img class="all_img" src="./build/client/pc-pet/assets/todo/choose/all.png">
                    </div>
                `;
            }
        }

        // 2. 进度数字 (分子和分母分别定位)
        let progressHtml = '';
        if (layout.num && layout.den) {
            const currentStr = String(task.current);
            const targetStr = String(task.target);

            // 分子
            progressHtml += `<div class="todo_progress" style="left: ${layout.num.left}px; top: ${layout.num.top}px;">`;
            for (let char of currentStr) {
                progressHtml += `<img class="todo_digit" src="./build/client/pc-pet/assets/todo/${char}.png">`;
            }
            progressHtml += '</div>';

            // 分母
            progressHtml += `<div class="todo_progress" style="left: ${layout.den.left}px; top: ${layout.den.top}px;">`;
            for (let char of targetStr) {
                const digit = parseInt(char);
                if (digit <= 5) {
                    progressHtml += `<img class="todo_digit" src="./build/client/pc-pet/assets/todo/${char}.png">`;
                } else {
                    progressHtml += `<span class="todo_digit_text">${char}</span>`;
                }
            }
            progressHtml += '</div>';
        }

        html += `
            <div class="todo_item">
                ${statusHtml}
                ${progressHtml}
            </div>
        `;
    });

    modal.innerHTML = html;

    mask.classList.add('active');
    modal.classList.add('active');
}

/**
 * 隐藏任务列表页面
 */
function hideTodoList() {
    const mask = document.getElementById('todoMask');
    const modal = document.getElementById('todoModal');
    if (mask) mask.classList.remove('active');
    if (modal) modal.classList.remove('active');
}

/**
 * 显示宠物对话气泡
 * @param {string} text - 要显示的文本内容
 * @param {number} duration - 显示持续时间（毫秒）
 * @param {number} disy - Y轴偏移量
 */
function showPop(text, duration, disy) {
    popShow = true;
    divRect = mainDiv.getBoundingClientRect();
    var popText = document.getElementById('popText');
    if (null == popText) {
        popText = document.createElement('Div');
        rootDiv.appendChild(popText);
    }
    popText.id = 'popText';
    popText.innerText = text;
    popText.className = 'popText';
    popText.addEventListener('mouseup', function(event) {
        // 在mouseup事件中检查标记
        event.stopPropagation(); // 阻止事件冒泡
        window.sgpetApp.trigger({
            action: sgpet.actions.CHAT,
            text: '你好',
        });
        console.log('[交互] 气泡触发聊天，挂起聊天任务，等待面板关闭后计入');
        pendingChat = true;
    });
    popText.addEventListener('mouseenter', function(event) {
        popIn = true;
    });
    var w = popText.offsetWidth;
    var h = popText.offsetHeight;
    var popW = w + 18 + 18;
    var popDiv = document.getElementById('popDiv');
    if (null == popDiv) {
        popDiv = document.createElement('Div');
        rootDiv.appendChild(popDiv);
    }
    popDiv.id = 'popDiv';
    popDiv.className = 'popBg';
    popDiv.style.width = popW + 'px';
    popDiv.style.height = h + 16 + 26 + 'px';
    var mainW = mainDiv.offsetWidth;
    var mainL = divRect.left + (mainW - popW) / 2;
    var popL = Math.max(Math.min(mainL, window.innerWidth - popW), 0);
    var popT = divRect.top + 20 - h + disy;
    popDiv.style.left = popL + 'px';
    popDiv.style.top = popT + 'px';
    popText.style.left = popL + 'px';
    popText.style.top = popT + 'px';
    //主题显示静止状态
    if (handleInfo.petState === 1) {
        // 如果正在展示成就图片，不应该被这里覆盖
        if (handleInfo.petState !== 11) {
            petImg.src = img_prefix_src + 'pet_still' + pet_acc + '.png';
        } else {
            console.log('[UI] showPop 跳过图片切换，因为正在展示成就 (State 11)');
        }
    }
    if (popTimeout) {
        clearTimeout(popTimeout);
        popTimeout = null;
    }
    popTimeout = setTimeout(() => {
        // 如果正在展示成就图片，不执行恢复逻辑
        if (handleInfo.petState === 11) {
            return;
        }
        console.log('[UI] 对话气泡消失，当前状态:', handleInfo.petState);
        var hashidepop = false;
        if (handleInfo.petState === 1) {
            hashidepop = true;
            hidePop();
            startSleep();
        }
        if (handleInfo.petState !== 10) {
            console.log('[宠物] 恢复正常状态');
            handleInfo.petState = 0;
            if (inPet) {
                enterApp();
            } else {
                back2Normal();
            }
        }
        if (!hashidepop) {
            hidePop();
        }
    }, duration);
}

/**
 * 显示宠物对话气泡
 * @param {string} text - 要显示的文本内容
 * @param {number} duration - 显示持续时间（毫秒）
 * @param {number} disy - Y轴偏移量
 * @param {number} disx - X轴偏移量
 */
function showPopRed(text, duration, disy, disx) {
    popShow = true;
    divRect = mainDiv.getBoundingClientRect();
    var popText = document.getElementById('popText');
    if (null == popText) {
        popText = document.createElement('Div');
        rootDiv.appendChild(popText);
    }
    popText.id = 'popText';
    popText.innerText = text;
    popText.className = 'popText';
    popText.addEventListener('mouseup', function(event) {
        // 在mouseup事件中检查标记
        event.stopPropagation(); // 阻止事件冒泡
        window.sgpetApp.trigger({
            action: sgpet.actions.CHAT,
            text: '你好',
        });
    });
    popText.addEventListener('mouseenter', function(event) {
        popIn = true;
    });
    var w = popText.offsetWidth;
    var h = popText.offsetHeight;
    var popW = w + 18 + 18;
    var popDiv = document.getElementById('popDiv');
    if (null == popDiv) {
        popDiv = document.createElement('Div');
        rootDiv.appendChild(popDiv);
    }
    popDiv.id = 'popDiv';
    popDiv.className = 'popBg';
    popDiv.style.width = popW + 'px';
    popDiv.style.height = h + 16 + 26 + 'px';
    var mainW = mainDiv.offsetWidth;
    var mainL = divRect.left + (mainW - popW) / 2;
    var popL = Math.max(Math.min(mainL, window.innerWidth - popW), 0) + disx;
    var popT = divRect.top + 20 - h + disy;
    popDiv.style.left = popL + 'px';
    popDiv.style.top = popT + 'px';
    popText.style.left = popL + 'px';
    popText.style.top = popT + 'px';
    //主题显示静止状态
    if (handleInfo.petState === 1) {
        petImg.src = img_prefix_src + 'pet_still' + pet_acc + '.png';
    }
    if (popTimeout) {
        clearTimeout(popTimeout);
        popTimeout = null;
    }
    popTimeout = setTimeout(() => {
        // 如果正在展示成就图片，不执行恢复逻辑
        if (handleInfo.petState === 11) {
            return;
        }
        console.log('[UI] 对话气泡消失，当前状态:', handleInfo.petState);
        var hashidepop = false;
        if (handleInfo.petState === 1) {
            hashidepop = true;
            hidePop();
            startSleep();
        }
        if (handleInfo.petState !== 10) {
            console.log('[宠物] 恢复正常状态');
            handleInfo.petState = 0;
            if (inPet) {
                enterApp();
            } else {
                back2Normal();
            }
        }
        if (!hashidepop) {
            hidePop();
        }
    }, duration);
}

/**
 * 隐藏对话气泡
 * 清除相关DOM元素和计时器
 */
function hidePop() {
    popShow = false;
    popIn = false;
    if (popTimeout) {
        clearTimeout(popTimeout);
        popTimeout = null;
    }
    showMorText = false;
    var popText = document.getElementById('popText');
    var popDiv = document.getElementById('popDiv');
    console.log('隐藏对话气泡', popText, popDiv);
    if (null !== popText && undefined !== popText) {
        rootDiv.removeChild(popText);
    }
    if (null !== popDiv && undefined !== popDiv) {
        rootDiv.removeChild(popDiv);
    }
    console.log('隐藏对话气泡');
}

/**
 * 隐藏早上信息
 * 清除早上问候信息及相关计时器
 */
function hideMorningInfo() {
    if (showMorText) {
        hidePop();
        if (popTimeout) {
            clearTimeout(popTimeout);
            popTimeout = null;
        }
    }
}

/**
 * 显示交互图标
 * 在宠物周围显示可交互的功能图标
 */
async function showIcon() {
    if (iconShow) {
        return;
    }
    iconShow = true;
    divRect = mainDiv.getBoundingClientRect();
    console.log('[UI] 显示交互图标');

    for (const n of config_data.petMaterials) {
        var child = document.createElement('img');

        if (n.action === 'red') {
            // 获取红色菜单状态
            let redStatus = await window.sgpet.storage.get("redStatus");
            // 如果存储中没有值，默认为true（open状态）
            if (redStatus === null || redStatus === undefined) {
                redStatus = "true";
                await window.sgpet.storage.set("redStatus", "true");
            }

            console.log('[UI] 红色菜单状态:', redStatus);

            // 根据状态显示不同图标
            if (redStatus === "true") {
                child.src = "".concat(img_prefix_src, "pet_btn_").concat(n.action, "_open").concat(".").concat(config_data.ext || "png");
            } else {
                child.src = "".concat(img_prefix_src, "pet_btn_").concat(n.action, "_close").concat(".").concat(config_data.ext || "png");
            }

            child.key = n.action;
            child.id = 'icon' + n.action;
            child.classList.add('icon');
            child.style.left = "".concat(divRect.left + n.left, "px");
            child.style.top = "".concat(divRect.top + n.top, "px");

            // 鼠标悬停显示提示
            child.addEventListener('mouseenter', async function() {
                const redStatus = await window.sgpet.storage.get("redStatus");
                var childMsg = document.createElement('img');

                // 根据当前状态显示不同提示
                if (redStatus === "true") {
                    childMsg.src = "".concat(img_prefix_src, "pet_btn_").concat(n.action, "_open_msg").concat(".").concat(config_data.ext || "png");
                } else {
                    childMsg.src = "".concat(img_prefix_src, "pet_btn_").concat(n.action, "_close_msg").concat(".").concat(config_data.ext || "png");
                }

                childMsg.key = n.action + 'msg';
                childMsg.id = 'iconmsg' + n.action;
                childMsg.classList.add('iconMsg');
                childMsg.style.left = "".concat(divRect.left + n.left, "px");
                childMsg.style.top = "".concat(divRect.top + n.top + 38, "px");
                rootDiv.appendChild(childMsg);
            });

            // 点击事件 - 切换状态
            child.onclick = async function() {
                try {
                    // 移除提示图标
                    if (document.getElementById('iconmsg' + n.action)) {
                        rootDiv.removeChild(document.getElementById('iconmsg' + n.action));
                    }

                    // 获取当前状态
                    let currentStatus = await window.sgpet.storage.get("redStatus");
                    if (currentStatus === null || currentStatus === undefined) {
                        currentStatus = "true";
                    }

                    // 切换状态
                    const newStatus = currentStatus === "true" ? "false" : "true";
                    await window.sgpet.storage.set("redStatus", newStatus);

                    console.log('[UI] 切换红色菜单状态:', currentStatus, '->', newStatus);

                    // 更新图标
                    if (newStatus === "true") {
                        this.src = "".concat(img_prefix_src, "pet_btn_").concat(n.action, "_open").concat(".").concat(config_data.ext || "png");
                    } else {
                        this.src = "".concat(img_prefix_src, "pet_btn_").concat(n.action, "_close").concat(".").concat(config_data.ext || "png");
                    }

                    // 显示切换成功的提示
                    const statusText = newStatus === "true" ? "打字变大功能已开启" : "打字变大功能已关闭";
                    showPopRed(statusText, 1000, -60, 50);
                    interactiveTimeout();
                } catch (error) {
                    console.error('[UI] 切换红色菜单状态出错:', error);
                    showPopRed("设置失败，请重试", 1000, -60, 50);
                }
            };
        } else {
            child.src = "".concat(img_prefix_src, "pet_btn_").concat(n.action, ".").concat(config_data.ext || "png");
            child.key = n.action;
            child.id = 'icon' + n.action;
            child.classList.add('icon');
            child.style.left = "".concat(divRect.left + n.left, "px");
            child.style.top = "".concat(divRect.top + n.top, "px");

            child.addEventListener('mouseenter', function() {
                var childMsg = document.createElement('img');
                childMsg.src = "".concat(img_prefix_src, "pet_btn_").concat(n.action, "_msg.").concat(config_data.ext || "png");
                childMsg.key = n.action + 'msg';
                childMsg.id = 'iconmsg' + n.action;
                childMsg.classList.add('iconMsg');
                childMsg.style.left = "".concat(divRect.left + n.left, "px");
                childMsg.style.top = "".concat(divRect.top + n.top + 38, "px");
                rootDiv.appendChild(childMsg);
            });

            if (n.action === 'chat') {
                child.onclick = function() {
                    console.log('[交互] 点击了 chat 按钮');
                    rootDiv.removeChild(document.getElementById('iconmsg' + n.action));
                    if (showMorText) {
                        hideMorningInfo();
                    }
                    window.sgpetApp.trigger({
                        action: sgpet.actions.CHAT,
                        text: '你好',
                    });
                    interactiveTimeout();
                    console.log('[交互] 挂起聊天任务，等待面板关闭后计入');
                    pendingChat = true;

                    if (handleInfo.petState !== 11) {
                        console.log('[交互] chat: 设置 petState = 1');
                        handleInfo.petState = 1;
                    } else {
                        console.log('[交互] chat 触发成就展示，跳过设置 petState = 1');
                    }

                    window.sgpetApp.addIntimateVal({
                        action_id: 7,
                    });
                };
            } else if (n.action === 'todo') {
                child.onclick = function() {
                    rootDiv.removeChild(document.getElementById('iconmsg' + n.action));
                    showTodoList();
                    interactiveTimeout();
                };
            } else if (n.action === 'mall') {
                child.onclick = function() {
                    rootDiv.removeChild(document.getElementById('iconmsg' + n.action));
                    if (showMorText) {
                        hideMorningInfo();
                    }
                    window.sgpetApp.openPetMall();
                    interactiveTimeout();
                };
            } else if (n.action === 'info') {
                child.onclick = function() {
                    rootDiv.removeChild(document.getElementById('iconmsg' + n.action));
                    window.sgpetApp.trigger({
                        action: sgpet.actions.PET_INFO
                    });
                };
            } else if (n.action === 'learn') {
                child.onclick = function() {
                    rootDiv.removeChild(document.getElementById('iconmsg' + n.action));
                    if (showMorText) {
                        hideMorningInfo();
                    }
                    hideIcon();
                    if (typeof window.showPomodoro === 'function') {
                        window.showPomodoro();
                    }
                    handleInfo.petState = 1;
                    window.sgpetApp.addIntimateVal({
                        action_id: getActionId(n.action),
                    });
                };
            } else if (n.action === 'chase') {
                child.onclick = function() {
                    rootDiv.removeChild(document.getElementById('iconmsg' + n.action))

                    console.log('[交互] 开始追逐，挂起玩耍任务，等待追逐结束后计入');
                    pendingPlayChase = true;

                    console.log('chase', handleInfo.petState)
                    if (handleInfo.petState === 0 ||
                        handleInfo.petState === 1 ||
                        handleInfo.petState === 5 ||
                        handleInfo.petState === 6 ||
                        handleInfo.petState === 10
                    ) {
                        handleInfo.petState = 7

                        chaseInfo.running = true
                        chaseInfo.startX = divRect.left
                        chaseInfo.startY = divRect.top
                        chaseInfo.chaseStartX = divRect.left
                        chaseInfo.chaseStartY = divRect.top // Fixed bug from Source: using top instead of left for Y
                        chaseInfo.curX = divRect.left
                        chaseInfo.curY = divRect.top
                        chaseInfo.w = divRect.width
                        chaseInfo.h = divRect.height

                        readyChase()

                        var transformText = 'translate(' + chaseInfo.startX + 'px,' + chaseInfo.startY + 'px)'
                        mainDiv.style.transform = transformText

                        if (chaseInterval) {
                            clearInterval(chaseInterval)
                            chaseInterval = null
                        }
                        chaseInterval = setInterval(() => {
                            back2Chase()
                        }, 50);

                        // 更新任务进度 (已提前)
                        // updateTodoProgress('play');

                        //30秒自动结束
                        /*
                        chaseTimeout = setTimeout(() => {
                          leaveChase()
                        }, 30*1000);
                        */
                    }
                }
            } else if (n.action === 'chat') {
                child.onclick = function() {
                    rootDiv.removeChild(document.getElementById('iconmsg' + n.action));
                    window.sgpetApp.trigger({
                        action: sgpet.actions.PET_INFO
                    });
                };
            } else {
                child.onclick = function() {
                    rootDiv.removeChild(document.getElementById('iconmsg' + n.action));
                    if (showMorText) {
                        hideMorningInfo();
                    }
                    config_data.petActionsListOperate.forEach(op => {
                        if (op.name === n.action) {
                            hideIcon();


                            if (handleInfo.petState !== 11) {
                                if (op.name === 'play') {
                                    updateTodoProgress('play');
                                } else if (op.name === 'eat' || op.name === 'drink') {
                                    updateTodoProgress('feed');
                                } else if (op.name === 'learn') {
                                    updateTodoProgress('focus', 10);
                                }
                            }
                            if (handleInfo.petState === 11) {
                                console.log('[交互] 触发成就展示(State 11)，跳过普通动作图片切换');
                                if (actionTimeout) {
                                    clearTimeout(actionTimeout);
                                    actionTimeout = null;
                                }
                                window.sgpetApp.addIntimateVal({
                                    action_id: getActionId(n.action),
                                });
                                return;
                            }

                            //显示对应图片
                            changeMainImg(op.name);
                            handleInfo.petState = 1;
                            if (actionTimeout) {
                                clearTimeout(actionTimeout);
                                actionTimeout = null;
                            }


                            //固定时间后恢复
                            actionTimeout = setTimeout(() => {
                                // 如果触发了成就展示，则不执行后续弹窗与状态恢复
                                // 如果正在展示成就图片，不执行恢复逻辑
                                if (handleInfo.petState === 11) {
                                    return;
                                }
                                console.log('[交互] 执行操作:', op.name);
                                const popData = op.nextAction.text[pet_acc] || op.nextAction.text[""];
                                if (op.name === 'drink' && isBetween2Hour(15, 16)) {
                                    showPop(popData.text, op.nextAction.during, 0);
                                } else if (op.name !== 'drink') {
                                    showPop(popData.text, op.nextAction.during, 0);
                                } else {
                                    // 如果正在展示成就图片，不执行恢复逻辑
                                    if (handleInfo.petState === 11) {
                                        return;
                                    }
                                    if (inPet) {
                                        if (settingState === 1) {
                                            handleInfo.petState = 0;
                                        } else {
                                            handleInfo.petState = 5;
                                        }
                                        enterApp();
                                    } else {
                                        back2Normal();
                                    }
                                }
                            }, op.during);
                            //爱心增加
                            window.sgpetApp.addIntimateVal({
                                action_id: getActionId(n.action),
                            });
                        }
                    });
                    interactiveTimeout();
                };
            }
        }

        child.addEventListener('mouseleave', function() {
            hideIconMsg();
        });

        rootDiv.appendChild(child);
    }
}

/**
 * 隐藏所有交互图标
 */
function hideIcon() {
    iconShow = false;
    var elements = document.getElementsByClassName("icon");
    console.log('[UI] 隐藏交互图标, 数量:', elements.length);
    for (var i = elements.length - 1; i >= 0; i--) {
        rootDiv.removeChild(elements[i]);
    }
    hideIconMsg();
}

/**
 * 隐藏图标消息提示
 */
function hideIconMsg() {
    var elements = document.getElementsByClassName("iconMsg");
    for (var i = elements.length - 1; i >= 0; i--) {
        rootDiv.removeChild(elements[i]);
    }
}

/**
 * 添加全屏透明层
 * 用于监听全屏点击事件，主要在追逐游戏和右键菜单时使用
 */
function addAllScreenDiv() {
    var mouseDiv = document.getElementById('mouseDiv');
    if (null == mouseDiv) {
        mouseDiv = document.createElement('Div');
        mouseDiv.id = 'mouseDiv';
        mouseDiv.className = 'mouseDiv';
        document.body.appendChild(mouseDiv);
    }
}

/**
 * 隐藏全屏透明层
 */
function hideAllScreenDiv() {
    var mouseDiv = document.getElementById('mouseDiv');
    if (null !== mouseDiv) {
        document.body.removeChild(mouseDiv);
    }
}

window.updateTodoProgress = updateTodoProgress;
window.showSpecialImage = showSpecialImage;
window.checkPendingAchievements = checkPendingAchievements;
window.resetTodoProgress = resetTodoProgress; // 方便调试重置进度

// 测试函数：手动触发指定索引的成就动画
window.testAchievement = function(index = 4) {
    console.log(`[Test] 手动触发成就动画, 索引: ${index}`);
    showSpecialImage(index);
};