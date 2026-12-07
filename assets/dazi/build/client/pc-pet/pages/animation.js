/**
 * PC宠物动画和移动相关功能模块
 * 本模块负责控制桌面宠物的各种动画状态和移动行为
 */
/**
 * 全局变量说明：
 * petImg - 宠物图片元素
 * mainDiv - 宠物容器主元素
 * img_prefix_src - 图片路径前缀
 * pet_acc - 宠物装饰后缀
 * panelOpen - 控制面板是否打开的标志
 * handleInfo - 宠物状态信息对象，含petState属性表示当前状态
 * move_left_X, move_right_X - 宠物移动的左右边界值
 * move_init_Y - 宠物初始Y坐标位置
 * keyframe1, keyframe2 - 动画关键帧名称
 * mouse_pos - 鼠标位置对象，包含x和y坐标
 * chaseInfo - 追逐状态信息对象，包含宠物追逐鼠标相关数据
 * actionTimeout, downTimeout, hurtTimeout, stopPlayTimeout, chasedTimeout - 各种动作的计时器
 * config_data - 配置数据对象，包含宠物各种状态的配置信息
 */

/**
 * 停止宠物移动
 * 将宠物图片切换为静止状态，并暂停动画
 */
function stopMove() {
    petImg.src = img_prefix_src + 'pet_still' + pet_acc + '.png';
    mainDiv.style.animationPlayState = 'paused';
}

/**
 * 播放宠物移动动画
 * 如果控制面板打开，则不执行动画
 * 否则切换为移动状态并播放动画
 */
function playMove() {
    // 当面板打开时不执行移动
    if (panelOpen) {
        console.log('面板打开，不执行移动');
        return;
    }
    // 当宠物不在特殊状态(9, 11)时，重置为正常状态(0)并播放动画
    if (handleInfo.petState !== 9 && handleInfo.petState !== 11) {
        console.log('状态重置为正常移动', pet_acc);
        handleInfo.petState = 0;
        petImg.src = img_prefix_src + 'pet_animation' + pet_acc + '.png';
        console.log('移动图片', petImg.src);
    }
    mainDiv.style.animationPlayState = 'running';
}

/**
 * 改变宠物主图片
 * @param {string} stateName - 状态名称，用于构建图片路径
 */
function changeMainImg(stateName) {
    if (handleInfo.petState === 11) {
        console.warn(`[Animation] 试图调用 changeMainImg(${stateName})，但当前处于成就展示状态 (State 11)，已拦截`);
        return;
    }
    console.log(`[Animation] changeMainImg: ${stateName}, current src: ${petImg.src}`);
    petImg.src = img_prefix_src + 'pet_' + stateName + pet_acc + '.png';
}

/**
 * 将宠物恢复到正常行走状态
 * 计算动画关键帧并设置相应的CSS动画
 * 
 * @param {number} transformCur - 当前变换位置（X轴）
 * @param {string} duration - 动画持续时间
 * @param {number} curScaleX - 当前X轴缩放值，用于确定朝向
 * @param {string} keyframeName - 关键帧名称
 */
function back2Move(transformCur, duration, curScaleX, keyframeName) {
    // 先停止当前动画
    mainDiv.style.animationName = 'none';
    var scaleX = 1;
    move_scale_x = 1;
    var totalWidth = move_right_X - move_left_X;
    var clampedX = Math.min(Math.max(transformCur, move_left_X), move_right_X);
    var distanceFromRight = move_right_X - clampedX;
    var ratio = totalWidth === 0 ? 0 : distanceFromRight / totalWidth;
    var durationSeconds = parseFloat(duration) || 0;
    var delaySeconds = 0 - ratio * durationSeconds;
    var transformX1 = 'translateX(' + move_right_X + 'px)';
    var transformX2 = 'translateX(' + move_left_X + 'px)';
    var keyframes = '{' +
        '0% { transform: ' + transformX1 + ' scaleX(' + scaleX + '); }' +
        '100% { transform: ' + transformX2 + ' scaleX(' + scaleX + '); }' +
        '}';
    mainDiv.style.transform = 'translateX(' + clampedX + 'px) scaleX(' + scaleX + ')';
    // 应用关键帧动画
    setKeyframes(keyframeName, keyframes);
    // 设置CSS动画属性
    mainDiv.style.animationName = keyframeName;
    mainDiv.style.animationIterationCount = 'infinite';
    mainDiv.style.animationTimingFunction = 'linear';
    mainDiv.style.animationFillMode = 'forwards';
    mainDiv.style.animationDuration = duration;
    mainDiv.style.animationDelay = delaySeconds + 's';
    // 如果宠物当前是正常状态，执行离开应用的逻辑
    if (handleInfo.petState === 0) {
        console.log('宠物当前是正常状态，执行离开应用的逻辑,petState:', handleInfo.petState);
        leaveApp();
    }
}

/**
 * 设置宠物下落动画
 * 从指定位置下落到地面
 * 
 * @param {number} startX - 起始X坐标
 * @param {number} startY - 起始Y坐标
 */
function back2Down(startX, startY) {
    // 构建起始和结束位置的变换字符串
    var transformText1 = 'translate(' + startX + 'px,' + '' + startY + 'px)';
    var transformText2 = 'translate(' + startX + 'px,' + '0px)';
    console.log('开始下落动画');
    // 切换为下落状态图片
    changeMainImg('down');
    mainDiv.style.animationName = 'none';
    mainDiv.style.animationDuration = '0s';
    mainDiv.style.animationDelay = '0s';
    mainDiv.style.animationPlayState = 'paused';
    mainDiv.style.transform = transformText1;
    void mainDiv.offsetHeight;
    // 创建下落动画关键帧
    var keyframes = '{' +
        '0% { transform: ' + transformText1 + '; }' +
        '100% { transform: ' + transformText2 + '; }' +
        '}';
    console.log('下落动画关键帧:', keyframes);
    // 应用关键帧动画
    setKeyframes(keyframe2, keyframes);
    // 获取当前元素位置
    divRect = mainDiv.getBoundingClientRect();
    // 根据下落高度计算动画持续时间
    var duration = 3 * Math.abs(startY) / window.innerHeight;
    // 设置CSS动画属性
    mainDiv.style.animationName = keyframe2;
    mainDiv.style.animationIterationCount = '1';
    mainDiv.style.animationTimingFunction = 'ease-in';
    mainDiv.style.animationFillMode = 'forwards';
    mainDiv.style.animationDuration = duration + 's';
    mainDiv.style.animationPlayState = 'running';
    // 清除可能存在的定时器
    if (actionTimeout) {
        clearTimeout(actionTimeout);
        actionTimeout = null;
    }
    if (downTimeout) {
        clearTimeout(downTimeout);
        downTimeout = null;
    }
    // 设置下落完成后的回调
    downTimeout = setTimeout(() => {
        console.log('下落完成，当前状态:', handleInfo.petState);
        // 根据当前状态和下落高度决定后续动作
        if (handleInfo.petState == 7) {
            // 如果是状态7（可能是某种特殊状态），停止玩耍
            stopPlayFrame();
        } else {
            // 如果下落高度大于100，显示受伤动画
            if (Math.abs(startY) > 100) {
                hurtFrame();
            } else {
                // 否则恢复正常移动
                console.log('恢复正常状态');
                handleInfo.petState = 0;
                back2Move(startX, '50.5265s', null, keyframe1);
            }
        }
    }, duration * 1000);
}

/**
 * 显示宠物受伤状态动画
 * 当从高处下落时触发
 */
function hurtFrame() {
    // 切换到受伤状态
    handleInfo.petState = 8;
    // 显示受伤图片
    petImg.src = img_prefix_src + config_data.otherInfo.hurt.src + pet_acc + '.png';
    // 显示对应文字提示
    showPop(config_data.otherInfo.hurt.text, config_data.otherInfo.hurt.during, 0);
    // 清除可能存在的定时器
    if (hurtTimeout) {
        clearTimeout(hurtTimeout);
        hurtTimeout = null;
    }
    // 设置受伤状态持续时间
    hurtTimeout = setTimeout(() => {
        console.log('受伤状态结束');
        // 恢复正常状态
        handleInfo.petState = 0;
        // 获取当前位置并恢复移动
        divRect = mainDiv.getBoundingClientRect();
        back2Move(divRect.left, '50.5265s', null, keyframe1);
    }, config_data.otherInfo.hurt.during);
}

/**
 * 停止玩耍状态动画
 * 显示停止玩耍的提示和图片
 */
function stopPlayFrame() {
    // 设置状态为8
    handleInfo.petState = 8;
    // 显示停止玩耍图片
    petImg.src = img_prefix_src + config_data.otherInfo.stopPlay.src + pet_acc + '.png';
    // 显示对应文字提示
    showPop(config_data.otherInfo.stopPlay.text, config_data.otherInfo.stopPlay.during, 0);
    if (pendingPlayChase) {
        console.log('[Todo] 追逐游戏结束，计入玩耍任务完成');
        try { updateTodoProgress('play'); } catch (e) { console.error('[Todo] 更新玩耍进度失败:', e); }
        pendingPlayChase = false;
        if (handleInfo.petState === 11) {
            return;
        }
    }
    // 清除可能存在的定时器
    if (stopPlayTimeout) {
        clearTimeout(stopPlayTimeout);
        stopPlayTimeout = null;
    }
    // 设置状态持续时间
    stopPlayTimeout = setTimeout(() => {
        console.log('玩耍状态结束');
        // 恢复正常状态
        handleInfo.petState = 0;
        // 获取当前位置并恢复移动
        divRect = mainDiv.getBoundingClientRect();
        back2Move(divRect.left, '50.5265s', null, keyframe1);
    }, config_data.otherInfo.stopPlay.during);
}

/**
 * 宠物追逐鼠标功能
 * 根据鼠标位置让宠物追逐鼠标
 */
function back2Chase() {
    // 计算鼠标位置（居中偏移）
    var curposX = mouse_pos.x - chaseInfo.w / 2;
    var curposY = mouse_pos.y - chaseInfo.h / 2;
    // 限制位置在有效范围内
    var posX = Math.min(Math.max(move_left_X, curposX), move_right_X);
    var posY = Math.max(-40, curposY);
    // 计算移动方向和距离
    var scaleDirection = 1; // 缩放方向，用于确定朝向
    var moveX = 0; // X方向移动距离
    var moveY = 0; // Y方向移动距离
    var stepX = 0; // X方向步长
    var stepY = 0; // Y方向步长
    // 计算当前位置与目标位置的绝对距离
    var distanceX = Math.abs(posX - chaseInfo.curX);
    var distanceY = Math.abs(posY - chaseInfo.curY);
    // 判断哪个方向距离更远（0为X方向，1为Y方向）
    var longerDistance = distanceX > distanceY ? 0 : 1;
    // 根据距离计算移动步长，保持合适的追逐速度
    if (distanceX !== 0 && distanceY !== 0) {
        if (longerDistance) {
            // Y方向距离更远，以Y方向为基准计算X方向
            stepY = 10;
            stepX = 10 * distanceX / distanceY;
        } else {
            // X方向距离更远，以X方向为基准计算Y方向
            stepX = 10;
            stepY = 10 * distanceY / distanceX;
        }
    } else if (distanceX === 0 && distanceY !== 0) {
        // 只有Y方向有距离
        stepX = 0;
        stepY = 10;
    } else if (distanceY === 0 && distanceX !== 0) {
        // 只有X方向有距离
        stepX = 10;
        stepY = 0;
    }
    // 根据目标位置与当前位置的关系，确定具体移动值和朝向
    if (posX > chaseInfo.curX) {
        moveX = Math.min(stepX, posX - chaseInfo.curX);
        scaleDirection = -1; // 向右看
    } else {
        moveX = Math.max(0 - stepX, posX - chaseInfo.curX);
        scaleDirection = 1; // 向左看
    }
    if (posY > chaseInfo.curY) {
        moveY = Math.min(stepY, posY - chaseInfo.curY);
    } else {
        moveY = Math.max(0 - stepY, posY - chaseInfo.curY);
    }
    // 计算与起始追逐点的距离，用于判断是否需要开始追逐
    var distanceFromStartX = chaseInfo.chaseStartX - curposX;
    var distanceFromStartY = chaseInfo.chaseStartY - curposY;
    if (moveX !== 0 || moveY !== 0) {
        // 如果当前已捕获鼠标但鼠标移动超过阈值，则开始追逐
        if (chaseInfo.catchd && (Math.abs(distanceFromStartX) > 50 || Math.abs(distanceFromStartY) > 50)) {
            // 清除捕获状态的计时器
            if (chasedTimeout) {
                clearTimeout(chasedTimeout);
                chasedTimeout = null;
            }
            console.log('开始追逐鼠标', distanceFromStartX, distanceFromStartY);
            // 切换到追逐图片
            petImg.src = img_prefix_src + 'pet_chase.png';
            // 设置为未捕获状态
            chaseInfo.catchd = false;
        }
        // 如果未捕获，则更新位置实现追逐效果
        if (!chaseInfo.catchd) {
            // 计算旋转角度
            var rotate = calculateAngle(posX - chaseInfo.curX, posY - chaseInfo.curY);
            // 设置缩放方向（朝向）
            // 用户反馈：pet_chase.png图片对应的scaleX(-1)跟现在方向相反，所以这里反转逻辑
            var scaleX = moveX > 0 ? '-1' : '1';
            // 计算新位置
            var curX = chaseInfo.curX + moveX;
            var curY = chaseInfo.curY + moveY - move_init_Y;
            curY = Math.min(curY, 0);
            // 更新当前位置信息
            chaseInfo.curX = curX;
            chaseInfo.curY = curY + move_init_Y;
            // 应用变换
            var rotateText = 'rotate(' + rotate + 'deg) ';
            var scaleText = 'scaleX(' + scaleX + ') ';
            var transformText = 'translate(' + curX + 'px,' + curY + 'px) ';
            mainDiv.style.transformOrigin = 'center center';
            mainDiv.style.transform = transformText + rotateText + scaleText;
        }
    } else {
        // 如果没有移动，且当前未捕获，则设置为捕获状态
        if (!chaseInfo.catchd) {
            chaseInfo.catchd = true;
            // 清除之前的计时器
            if (chasedTimeout) {
                clearTimeout(chasedTimeout);
                chasedTimeout = null;
            }
            // 设置短暂延迟后的捕获动作
            chasedTimeout = setTimeout(() => {
                // 确认捕获状态
                chaseInfo.catchd = true;
                // 更新起始追逐位置
                chaseInfo.chaseStartX = chaseInfo.curX;
                chaseInfo.chaseStartY = chaseInfo.curY;
                // 切换到捕获图片
                petImg.src = img_prefix_src + 'pet_catched.png';
                // 如果是捕获状态，更新位置和变换
                if (chaseInfo.catchd) {
                    var curX = chaseInfo.curX;
                    var curY = chaseInfo.curY - move_init_Y;
                    // 应用变换（重置旋转和缩放）
                    var rotateText = 'rotate(0deg) ';
                    var scaleText = 'scaleX(1) ';
                    var transformText = 'translate(' + curX + 'px,' + curY + 'px) ';
                    mainDiv.style.transform = transformText + rotateText + scaleText;
                }
            }, 100);
        }
    }
}

/**
 * 追逐鼠标后的停留状态
 * 将宠物设置为静止状态并开始睡眠动画
 */
function chase2Stay() {
    // 设置宠物状态为5
    handleInfo.petState = 5;
    // 获取当前位置
    var curX = chaseInfo.curX;
    var curY = chaseInfo.curY - move_init_Y;
    // 应用变换（重置旋转和缩放）
    var rotateText = 'rotate(0deg) ';
    var scaleText = 'scaleX(1) ';
    var transformText = 'translate(' + curX + 'px,' + curY + 'px) ';
    mainDiv.style.transform = transformText + rotateText + scaleText;
    // 开始睡眠动画
    startSleep();
    // 如果宠物不在特殊状态(10)，则停止移动
    if (handleInfo.petState !== 10) {
        stopMove();
    }
}
