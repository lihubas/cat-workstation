// 互动超时和状态管理模块

/**
 * 清除所有互动超时计时器
 * 在用户与宠物开始互动时调用，取消之前设置的不活跃状态计时器
 */
function clearHasActionTimeout() {
    if (hasActionTimeout1) {
        clearTimeout(hasActionTimeout1);
        hasActionTimeout1 = null;
    }
    if (hasActionTimeout2) {
        clearTimeout(hasActionTimeout2);
        hasActionTimeout2 = null;
    }
    if (hasActionTimeout3) {
        clearTimeout(hasActionTimeout3);
        hasActionTimeout3 = null;
    }
}

/**
 * 设置互动超时状态计时器
 * 当用户长时间不与宠物互动时，宠物会逐渐进入不同的不活跃状态
 * 分别在30分钟、1小时和3小时后触发不同状态
 */
function interactiveTimeout() {
    clearHasActionTimeout();
    // 30分钟无互动状态
    hasActionTimeout1 = setTimeout(() => {
        console.log('[宠物] 进入30分钟无互动状态');
        showStep1();
    }, 30 * 60 * 1000);

    // 1小时无互动状态
    hasActionTimeout2 = setTimeout(() => {
        console.log('[宠物] 进入1小时无互动状态');
        showStep2();
    }, 60 * 60 * 1000);

    // 3小时无互动状态
    hasActionTimeout3 = setTimeout(() => {
        console.log('[宠物] 进入3小时无互动状态');
        showStep3();
    }, 180 * 60 * 1000);
}

/**
 * 显示第一阶段无互动状态（30分钟）
 * 更换宠物图片并显示对应提示信息
 */
function showStep1() {
    stopMove();
    petImg.src = img_prefix_src + 'pet_unactive_30min' + pet_acc + '.png';
    const popConfig = config_data.petUnactivePop.unactive_30min;
    const popData = popConfig.list[pet_acc] || popConfig.list[""];
    showPop(
        popData.text,
        popConfig.during,
        0
    );
}

/**
 * 显示第二阶段无互动状态（1小时）
 * 更换宠物图片并显示对应提示信息
 */
function showStep2() {
    stopMove();
    petImg.src = img_prefix_src + 'pet_unactive_1h' + pet_acc + '.png';
    const popConfig = config_data.petUnactivePop.unactive_1h;
    const popData = popConfig.list[pet_acc] || popConfig.list[""];
    showPop(
        popData.text,
        popConfig.during,
        0
    );
}

/**
 * 显示第三阶段无互动状态（3小时）
 * 更换宠物图片并显示对应提示信息
 */
function showStep3() {
    stopMove();
    petImg.src = img_prefix_src + 'pet_unactive_3h' + pet_acc + '.png';
    const popConfig = config_data.petUnactivePop.unactive_3h;
    const popData = popConfig.list[pet_acc] || popConfig.list[""];
    showPop(
        popData.text,
        popConfig.during,
        0
    );
}

/**
 * 停止互动计时器
 * 清除当前的互动计时器，通常在开始新互动或切换状态时调用
 */
function stopInteractive() {
    if (actionTimeout) {
        clearTimeout(actionTimeout);
        actionTimeout = null;
    }
}