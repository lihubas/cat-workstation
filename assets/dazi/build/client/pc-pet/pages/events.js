// 事件监听和处理模块

// 添加全局变量跟踪缩小间隔
var shrinkInterval = null;

// 添加全局变量表示初始化状态
// var isInitialized = false;
var hasSet = -1;

/**
 * 初始化所有事件监听器
 * 包括系统事件、用户交互事件和宠物状态变化事件
 */
function initEventListeners() {
    // 初始化完成事件(登录->宠物信息)
    window.sgpetApp.event.on('inited', ({ userInfo, petInfo }) => {
        console.log('[事件] 初始化完成', { userInfo, petInfo });
        // isInitialized = true; // 设置初始化完成标志
        if (petInfo && petInfo.has_set !== undefined) {
            console.log('[事件] 初始化完成，有领养宠物', petInfo.has_set);
            hasSet = petInfo.has_set;
        }
        back2Normal();
    });

    // 全局鼠标点击事件
    window.sgpetApp.event.on('globalMouseDown', (e) => {
        // if (!isInitialized) return; // 未初始化完成时不响应
        console.log('[事件] 鼠标点击', e);
    });

    // 键盘按键事件
    window.sgpetApp.event.on('keyboard', async({ key }) => {
        console.log('[事件] 键盘按键:', key);
        if (hasSet === 0) {
            console.log('未领养，不响应键盘事件');
            return;
        }
        if ((handleInfo.petState !== 0 && handleInfo.petState !== 5) || iconShow) {
            console.log('[交互] 当前状态或菜单显示中，忽略键盘事件', handleInfo.petState, iconShow);
            return;
        }

        if (key == 32 || key === ' ' || key === 'Spacebar') { // 空格键 (Key Code: 32)
            console.log('[交互] 空格键触发 pet_idle 动画');
            handleInfo.petState = 1; // 设置为交互状态
            stopMove(); // 停止当前移动
            changeMainImg('idle'); // 切换到 idle 动画 (pet_idle.png)

            // 2秒后恢复正常状态
            setTimeout(() => {
                if (handleInfo.petState === 1) {
                    console.log('[交互] 空格键动画结束，恢复正常状态');
                    back2Normal();
                }
            }, 2000);
        } else if (key == 13 || key === 'Enter') { // 回车键 (Key Code: 13)
            console.log('[交互] 回车键触发 pet_pet_dog 动画');
            handleInfo.petState = 1; // 设置为交互状态
            stopMove(); // 停止当前移动
            changeMainImg('pet_dog'); // 切换到 pet_dog 动画 (pet_pet_dog.png)

            // 2秒后恢复正常状态
            setTimeout(() => {
                if (handleInfo.petState === 1) {
                    console.log('[交互] 回车键动画结束，恢复正常状态');
                    back2Normal();
                }
            }, 2000);
        }
    });

    // 用户信息变化事件
    window.sgpetApp.event.on('userChange', (userInfo) => {
        console.log('[事件] 用户信息变化', userInfo);
    });

    // 设置变化事件
    window.sgpetApp.event.on('settingChange', (data) => {
        console.log('[事件] 设置变化', data);
        if (settingState !== data.runRange) {
            settingState = data.runRange;
            if (data.runRange === 1) {
                console.log('设置变化，恢复移动,从静止变成移动');
                handleInfo.petState = 0;
                hidePop();
                panelOpen = false;
                back2Move(-54, '50.5265s', null, keyframe1);
            } else {
                handleInfo.petState = 5;
                hidePop();
                stopMove();
            }
        }
    });

    // 宠物信息变化事件
    window.sgpetApp.event.on('petInfoChange', (petInfo) => {
        console.log('[事件] 宠物信息变化', petInfo);
        pet_acc = petInfo.curr_use_commodity_id;
        if (handleInfo.petState === 5) {
            petImg.src = img_prefix_src + 'pet_still' + pet_acc + '.png';
        }
    });

    // 面板打开事件
    window.sgpetApp.event.on('panelOpen', (id) => {
        console.log('[事件] 面板打开', id);
        panelOpenId = id;
        panelOpen = true;
        hideIcon();
        hidePop();
        stopMove();
    });

    // 面板关闭事件
    window.sgpetApp.event.on('panelClose', () => {
        console.log('[事件] 面板关闭，当前宠物状态:', handleInfo.petState);
        panelOpen = false;
        console.log('[事件] 面板关闭，panelOpenId:', panelOpenId);
        if (pendingChat) {
            console.log('[Todo] 检测到挂起的聊天任务，面板关闭后计入完成');
            try { updateTodoProgress('chat'); } catch (e) { console.error('[Todo] 更新聊天进度失败:', e); }
            pendingChat = false;
        }
        if (rightPanel) {
            hideAllScreenDiv();
            rightPanel = false;
        }
        if (handleInfo.petState !== 3 && handleInfo.petState !== 11) {
            if (settingState == 1) {
                handleInfo.petState = 0;
                leaveApp();
            } else {
                handleInfo.petState = 5;
                back2Normal();
            }
        }
    });

    // 消息事件
    window.sgpetApp.event.on('message', () => {
        console.log('[事件] 收到消息', event, data);
    });

    // 爱心值增加事件
    window.sgpetApp.event.on('addIntimateVal', ({ actionId, actionValue, value }) => {
        console.log('[事件] 爱心值增加', { actionId, actionValue, value });
    });

    // 设置就绪事件
    window.sgpetApp.event.on('hasSetReady', (data) => {
        console.log('[事件] 设置就绪', data);
        if (data && data.has_set !== undefined) {
            console.log('[事件] 初始化完成，有领养宠物', data.has_set);
            hasSet = data.has_set;
        }
        back2Normal();
    });

    // 宠物鼠标进入事件
    pet.addEventListener('mouseenter', (event) => {
        // if (!isInitialized) return; // 未初始化完成时不响应
        if (hasSet === 0) {
            console.log('未领养，不响应键盘初始化');
            return;
        }
        console.log('[交互] 鼠标进入宠物区域');

        event.stopPropagation();
        if ((handleInfo.petState == 0 && settingState == 1 && !panelOpen) ||
            (handleInfo.petState == 5 && settingState == 2 && !panelOpen) ||
            handleInfo.petState === 10) {
            inPet = true;
            enterApp();
        }
    });

    // 宠物右键菜单事件
    pet.addEventListener('contextmenu', function(event) {
        // if (!isInitialized) {
        //     event.preventDefault();
        //     return false; // 未初始化完成时不响应右键
        // }

        // 检查宠物是否处于打字状态
        if (hasSet === 0) {
            console.log('未领养，不响应键盘初始化');
            return;
        }
        const currentSize = parseInt(petImg.style.width) || 120;
        if (currentSize > 120 || petImg.src.includes('pet_write') || petImg.src.includes('pet_max')) {
            // 宠物正在打字动画中，忽略右键菜单事件
            console.log('[交互] 宠物正在打字动画中，忽略右键菜单事件');
            event.preventDefault();
            return false;
        }
        if (hasSet === 0) {
            console.log('[交互] 没有领养宠物，忽略右键菜单事件');
            event.preventDefault();
            return false;
        }
        console.log('[交互] 宠物右键点击');
        return;
    });

    // 全局鼠标按下事件
    document.onmousedown = function(event) {
        // if (!isInitialized) return; // 未初始化完成时不响应
        if (hasSet === 0) {
            console.log('未领养，不响应键盘初始化');
            return;
        }
        var mouseX = event.pageX;
        var mouseY = event.pageY;

        // 检查宠物是否处于打字状态
        const currentSize = parseInt(petImg.style.width) || 120;
        if (currentSize > 120 || petImg.src.includes('pet_write') || petImg.src.includes('pet_max')) {
            // 宠物正在打字动画中，忽略鼠标点击
            console.log('[交互] 宠物正在打字动画中，忽略鼠标点击事件');
            return;
        }

        if (handleInfo.petState !== 4 && handleInfo.petState !== 8 && !rightPanel) {
            const elements = document.elementsFromPoint(mouseX, mouseY);
            if (elements.length > 0) {
                console.log('[交互] 点击元素ID:', elements[0].id);
                if (elements[0].id === 'pet_img' && event.button === 0) {
                    handleInfo.petState = 2;
                    pet_move_start_point.mouse.x = mouseX;
                    pet_move_start_point.mouse.y = mouseY;
                    pet_move_start_point.pet = getTransformValue(mainDiv);
                    console.log('[宠物] 开始准备拖拽', pet_move_start_point.pet);
                }
            }
        }
    };

    // 全局鼠标抬起事件
    document.onmouseup = function(event) {
        // if (!isInitialized) return; // 未初始化完成时不响应
        if (hasSet === 0) {
            console.log('未领养，不响应键盘初始化');
            return;
        }
        console.log('[交互] 鼠标抬起,event.button:', event.button);

        // 检查宠物是否处于打字状态
        const currentSize = parseInt(petImg.style.width) || 120;
        if (currentSize > 120 || petImg.src.includes('pet_write') || petImg.src.includes('pet_max')) {
            // 宠物正在打字动画中，忽略鼠标抬起事件
            return;
        }

        var mouseX = event.pageX;
        var mouseY = event.pageY;
        const elements = document.elementsFromPoint(mouseX, mouseY);

        //右键
        if (event.button === 2 &&
            elements[0].id === 'pet_img' &&
            handleInfo.petState !== 4) {
            console.log('[交互] 右键点击,handleInfo.petState !== 4,', event.button, handleInfo.petState);
            hidePop();
            stopInteractive();
            if (hasSet === 0) {
                console.log('没有领养，右');
                return;
            }
            // addAllScreenDiv();
            rightPanel = true;
            window.sgpetApp.trigger({
                action: sgpet.actions.RIGHT_PANEL,
                event: event,
            });
            if (chaseInfo.running && settingState === 1) {
                leaveChase();
                chaseInfo.running = false;
            }
        }
        //左键
        if (chaseInfo.running) {
            leaveChase();
            chaseInfo.running = false;
        } else if (event.button === 0 && rightPanel && elements.length == 2) {
            console.log('[交互] 左键点击', event.button, handleInfo.petState);
            window.sgpetApp.close();
        } else if (handleInfo.petState < 3 && !chaseInfo.running) {
            console.log('[交互] 左键点击', event.button, handleInfo.petState);
            if (handleInfo.petState === 2) {
                if (settingState === 1) {
                    handleInfo.petState = 0;
                } else {
                    handleInfo.petState = 5;
                }
            }
            if ((!showMorText || handleInfo.petState === 2) &&
                event.button === 0 &&
                !panelOpen) {
                console.log('[交互] 左键点击', event.button, handleInfo.petState);
                // enterApp();
                handleInfo.petState = 5;
            }
        } else if (handleInfo.petState === 3) {
            handleInfo.petState = 4;
            console.log('[宠物] 结束移动');
            if (settingState === 1) {
                back2Down(pet_move_start_point.transx, pet_move_start_point.transy);
            } else {
                handleInfo.petState = 5;
                if (inPet) {
                    // enterApp();
                } else {
                    stopMove();
                }
            }
        }
    };

    // 全局鼠标移动事件
    document.onmousemove = function(event) {
        // if (!isInitialized) return; // 未初始化完成时不响应
        if (hasSet === 0) {
            console.log('未领养，不响应键盘初始化');
            return;
        }
        var mouseX = event.pageX;
        var mouseY = event.pageY;
        mouse_pos.x = mouseX;
        mouse_pos.y = mouseY;
        var disx = mouseX - pet_move_start_point.mouse.x;
        var disy = mouseY - pet_move_start_point.mouse.y;
        var transx = Math.min(Math.max(pet_move_start_point.pet.translateX + disx, move_left_X), move_right_X);
        var transy = pet_move_start_point.pet.translateY - move_init_Y + disy;
        var transformText = 'translate(' + transx + 'px,' + '' + transy + 'px)';
        if (handleInfo.petState == 3) {
            pet_move_start_point.transx = transx;
            pet_move_start_point.transy = transy;
            pet_move_start_point.transformText = transformText;
            mainDiv.style.transform = transformText;
        } else if (handleInfo.petState == 2 && (Math.abs(disx) > 20 || Math.abs(disy) > 20)) {
            console.log('[宠物] 开始拖拽移动');
            handleInfo.petState = 3;
            readyStruggle();
            mainDiv.style.transform = transformText;
        }
    };

    // 根div鼠标移动事件
    rootDiv.onmousemove = function(event) {
        // if (!isInitialized) return; // 未初始化完成时不响应
        if (hasSet === 0) {
            console.log('未领养，不响应键盘初始化');
            return;
        }
        var mouseX = event.pageX;
        var mouseY = event.pageY;

        // 检查宠物是否处于打字状态
        const currentSize = parseInt(petImg.style.width) || 120;
        if (currentSize > 120 || petImg.src.includes('pet_write') || petImg.src.includes('pet_max')) {
            // 宠物正在打字动画中，忽略移动事件
            return;
        }

        if (handleInfo.petState == 1 || handleInfo.petState == 5 || handleInfo.petState == 0) {
            const elements = document.elementsFromPoint(mouseX, mouseY);
            var popDiv = document.getElementById('popDiv');
            if (!elements.includes(mainDiv) && !elements.includes(popDiv)) {
                console.log('[交互] 鼠标移出宠物区域');
                leaveApp();
            }
        }
    };

    // 根div鼠标离开事件
    rootDiv.onmouseleave = function(event) {
        // if (!isInitialized) return; // 未初始化完成时不响应
        if (hasSet === 0) {
            console.log('未领养，不响应键盘初始化');
            return;
        }
        // 检查宠物是否处于打字状态
        const currentSize = parseInt(petImg.style.width) || 120;
        if (currentSize > 120 || petImg.src.includes('pet_write') || petImg.src.includes('pet_max')) {
            // 宠物正在打字动画中，忽略离开事件
            return;
        }

        if (handleInfo.petState == 1 || handleInfo.petState == 5 || handleInfo.petState == 0) {
            console.log('[交互] 鼠标离开根div', handleInfo.petState);
            leaveApp();
        }
    };
}

/**
 * 进入应用状态
 * 当鼠标悬停在宠物上时触发，显示交互图标和对话框
 */
function enterApp() {
    if (hasSet === 0) {
        console.log('未领养，不响应键盘初始化');
        return;
    }
    if (rightPanel) {
        return;
    }
    clearHasActionTimeout();
    hidePop();
    if ((handleInfo.petState == 0 && settingState == 1 && !panelOpen) ||
        (handleInfo.petState == 5 && settingState == 2 && !panelOpen) ||
        handleInfo.petState === 10 ||
        handleInfo.petState === 2) {
        if (sleepInterval) {
            clearInterval(sleepInterval);
            sleepInterval = null;
        }
        handleInfo.petState = 5;
        stopMove();
        showIcon();
    }
}

/**
 * 离开应用状态
 * 当鼠标离开宠物区域时触发，隐藏交互图标，返回正常状态
 */
function leaveApp() {
    if (hasSet === 0) {
        console.log('未领养，不响应键盘初始化');
        return;
    }
    if (panelOpen) {
        console.log('面板打开，不执行离开应用的逻辑');
        return;
    }
    if (settingState === 2) {
        if (sleepInterval) {
            clearInterval(sleepInterval);
            sleepInterval = null;
        }
    }
    //开始倒计时
    interactiveTimeout();
    if (showMorText) {
        hideMorningInfo();
    }
    inPet = false;
    console.log('[宠物] 离开应用，弹窗状态:', popIn);

    // 如果正在展示成就图片，不执行恢复逻辑
    if (handleInfo.petState === 11) {
        return;
    }

    if (handleInfo.petState !== 1) {
        if (settingState === 1) {
            handleInfo.petState = 0;
        } else {
            handleInfo.petState = 5;
        }
        back2Normal();
        hideIcon();
    }
}

/**
 * 返回正常状态
 * 根据设置状态决定宠物是否移动或静止
 */
function back2Normal() {
    if (hasSet === 0) {
        console.log('未领养，不响应键盘初始化');
        return;
    }
    if (rightPanel) {
        return;
    }
    // 如果正在展示成就图片，不恢复到正常状态
    if (handleInfo.petState === 11) {
        return;
    }
    startSleep();
    if (handleInfo.petState !== 10) {
        if (settingState === 1) {
            console.log('[宠物] 回到正常移动状态');
            handleInfo.petState = 0;
            playMove();
        } else if (
            settingState === 2 &&
            handleInfo.petState !== 5
        ) {
            handleInfo.petState = 5;
            stopMove();
        }
    }
}

/**
 * 准备挣扎状态
 * 当宠物被拖拽时进入此状态
 */
function readyStruggle() {
    if (hasSet === 0) {
        console.log('未领养，不响应键盘初始化');
        return;
    }
    if (chaseInfo.running) {
        if (chaseTimeout) {
            clearTimeout(chaseTimeout);
            chaseTimeout = null;
        }
        if (chaseInterval) {
            clearTimeout(chaseInterval);
            chaseInterval = null;
        }
        hideAllScreenDiv();
        chaseInfo.running = false;
    }
    //停止互动timeout
    stopInteractive();
    hideIcon();
    inPet = false;
    //隐藏pop
    hidePop();
    changeMainImg('struggle');
    mainDiv.style.animationName = 'none';
    window.sgpetApp.close();
}

/**
 * 准备追逐状态
 * 宠物进入追逐鼠标的游戏模式
 */
function readyChase() {
    if (hasSet === 0) {
        console.log('未领养，不响应键盘初始化');
        return;
    }
    hideIcon();
    inPet = false;
    //隐藏pop
    hidePop();
    addAllScreenDiv();
    chaseInfo.catchd = false;
    petImg.src = img_prefix_src + 'pet_chase.png';
    mainDiv.style.animationName = 'none';
    mainDiv.style.animationPlayState = 'paused';
}

/**
 * 离开鼠标追逐状态
 * 结束追逐游戏，宠物回到正常状态
 */
function leaveChase() {
    if (hasSet === 0) {
        console.log('未领养，不响应键盘初始化');
        return;
    }
    if (!chaseInfo.running) {
        return;
    }
    if (chaseTimeout) {
        clearTimeout(chaseTimeout);
        chaseTimeout = null;
    }
    if (chaseInterval) {
        clearTimeout(chaseInterval);
        chaseInterval = null;
    }
    if (chasedTimeout) {
        clearTimeout(chasedTimeout);
        chasedTimeout = null;
    }
    if (!rightPanel) {
        hideAllScreenDiv();
    }
    //掉落
    console.log('[宠物] 结束追逐');
    if (settingState === 1 && !rightPanel) {
        handleInfo.petState = 4;
        changeMainImg('struggle');
        divRect = mainDiv.getBoundingClientRect();
        var startY = divRect.top - move_init_Y;
        back2Down(divRect.left, startY);
        console.log('[宠物] 开始掉落', { x: divRect.left, y: startY });
    } else {
        chase2Stay();
    }
}

/**
 * 从静止状态到下落
 * 宠物从静止状态开始下落动画
 */
function stay2Down() {
    if (hasSet === 0) {
        console.log('未领养，不响应键盘初始化');
        return;
    }
    var distop = mainDiv.getBoundingClientRect().top;
    if (distop !== move_init_Y) {
        handleInfo.petState = 4;
        petImg.src = img_prefix_src + 'pet_struggle' + pet_acc + '.png';
        divRect = mainDiv.getBoundingClientRect();
        var startY = divRect.top - move_init_Y;
        back2Down(divRect.left, startY);
    } else {
        handleInfo.petState = 0;
        startSleep();
        if (handleInfo.petState !== 10) {
            back2Move(-54, '50.5265s', null, keyframe1);
        }
    }
}

/**
 * 返回睡眠状态
 * 宠物进入睡眠模式，显示睡眠相关对话框
 */
function back2Sleep() {
    if (hasSet === 0) {
        console.log('未领养，不响应键盘初始化');
        return;
    }
    handleInfo.petState = 10;
    petImg.src = img_prefix_src + 'pet_idle' + pet_acc + '.png';
    var startX = mainDiv.getBoundingClientRect().left;
    var startY = mainDiv.getBoundingClientRect().top - move_init_Y;
    var transformText = 'translate(' + startX + 'px,' + startY + 'px)';
    mainDiv.style.transform = transformText;
    mainDiv.style.animationName = 'none';
    mainDiv.style.animationPlayState = 'paused';
    showPop(
        config_data.petUnactivePop.sleep.list[pet_acc].text,
        config_data.petUnactivePop.sleep.during,
        0
    );
}

/**
 * 判断是否应该睡觉
 * 根据当前时间判断宠物是否应该进入睡眠状态
 */
function isSleep() {
    if (hasSet === 0) {
        console.log('未领养，不响应键盘初始化');
        return;
    }
    if (rightPanel || popShow || panelOpen) {
        return;
    }
    if ((handleInfo.petState === 0 && settingState === 1) ||
        (handleInfo.petState === 5 && settingState === 2) ||
        handleInfo.petState === 1) {
        if (isBetween2Hour(13, 14) || isBetween2Hour(7, 8)) {
            console.log('[宠物] 根据时间进入睡眠状态', handleInfo.petState);
            back2Sleep();
        }
    }
    if (handleInfo.petState === 10) {
        if (!isBetween2Hour(13, 14) && !isBetween2Hour(7, 8)) {
            console.log('[宠物] 睡眠时间结束，恢复移动');
            handleInfo.petState = 0;
            divRect = mainDiv.getBoundingClientRect();
            back2Move(divRect.left, '50.5265s', null, keyframe1);
        }
    }
}

/**
 * 开始睡眠检测
 * 设置定时器定期检查是否应该进入睡眠状态
 */
function startSleep() {
    return;
    if (rightPanel) {
        return;
    }
    //判断是否在睡觉
    isSleep();
    if (sleepInterval) {
        clearInterval(sleepInterval);
        sleepInterval = null;
    }
    console.log('[宠物] 当前状态:', handleInfo.petState);
    if (handleInfo.petState === 10) {
        sleepInterval = setInterval(() => {
            isSleep();
        }, 1000);
    }
}