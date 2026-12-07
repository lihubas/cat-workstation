// 鼠标跟随功能模块

// 鼠标移动监听，更新全局mouse_pos
window.addEventListener('mousemove', function(event) {
    mouse_pos.x = event.clientX;
    mouse_pos.y = event.clientY;
});

// 鼠标抬起监听，停止追逐
window.addEventListener('mouseup', function(event) {
    // 左键
    if (chaseInfo.running) {
        leaveChase();
        chaseInfo.running = false;
    }
});

// 追逐准备
function readyChase() {
    hideIcon();
    inPet = false;
    // window.sgpetApp.hidePetMessage();

    // 隐藏pop
    hidePop();

    addAllScreenDiv();

    chaseInfo.catchd = false;
    petImg.src = img_prefix_src + 'pet_chase.png'; 
    
    mainDiv.style.animationName = 'none';
    mainDiv.style.animationPlayState = 'paused';
}

// 离开追逐
function leaveChase() {
    if (!chaseInfo.running) {
        return;
    }

    if (chaseTimeout) {
        clearTimeout(chaseTimeout);
        chaseTimeout = null;
    }
    if (chaseInterval) {
        clearInterval(chaseInterval);
        chaseInterval = null;
    }
    if (chasedTimeout) {
        clearTimeout(chasedTimeout);
        chasedTimeout = null;
    }

    if (!rightPanel) {
        hideAllScreenDiv();
    }

    // 掉落
    console.log('离开追逐');
    if (settingState === 1 && !rightPanel) {
        handleInfo.petState = 4;
        changeMainImg('struggle');
        divRect = mainDiv.getBoundingClientRect();
        var startY = divRect.top - move_init_Y;
        back2Down(divRect.left, startY);
        console.log('开始掉落', divRect.left, startY);
    } else {
        chase2Stay();
    }
}
