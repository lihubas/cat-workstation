document.addEventListener('DOMContentLoaded', () => {
    // DOM 元素
    const pomodoroContainer = document.getElementById('pomodoro-container');
    const petElement = document.getElementById('pet');
    const mainDiv = document.getElementById('main_div');
    const minTensImg = document.getElementById('min-tens');
    const minUnitsImg = document.getElementById('min-units');
    const secTensImg = document.getElementById('sec-tens');
    const secUnitsImg = document.getElementById('sec-units');
    const startBtn = document.getElementById('start-btn');
    const pauseBtn = document.getElementById('pause-btn');
    const resetBtn = document.getElementById('reset-btn');
    const workModeBtn = document.getElementById('work-mode-btn');
    const breakModeBtn = document.getElementById('break-mode-btn');
    const selectionBg = document.getElementById('selection-bg');
    const closeBtn = document.getElementById('close-pomodoro-btn');

    // 图片路径基准
    const assetPath = './build/client/pc-pet/assets/pomodoro/';

    // 时间设置（单位：秒）
    const WORK_TIME = 30 * 60; // 30分钟
    const BREAK_TIME = 5 * 60;  // 5分钟

    // 状态变量
    let currentTime = WORK_TIME;
    let timerId = null;
    let isRunning = false;
    let isWorkMode = true;
    let petOriginalDisplay = '';
    let prePomodoroPetState = null;
    let isDragging = false;
    let autoPositionEnabled = true;

    // 监听主容器位置变化
    new ResizeObserver(() => {
        if (!isDragging && autoPositionEnabled && pomodoroContainer.style.display !== 'none') {
            const mainRect = mainDiv.getBoundingClientRect();
            pomodoroContainer.style.top = `${mainRect.top}px`;
            pomodoroContainer.style.left = `${mainRect.left + 20}px`;
        }
    }).observe(mainDiv);

    let initialMouseX = 0;
    let initialMouseY = 0;
    let initialContainerX = 0;
    let initialContainerY = 0;

    // 更新时间显示 (图片替换)
    function updateDisplay() {
        const minutes = Math.floor(currentTime / 60);
        const seconds = currentTime % 60;

        const mTens = Math.floor(minutes / 10);
        const mUnits = minutes % 10;
        const sTens = Math.floor(seconds / 10);
        const sUnits = seconds % 10;

        minTensImg.src = `${assetPath}digits/${mTens}.png`;
        minUnitsImg.src = `${assetPath}digits/${mUnits}.png`;
        secTensImg.src = `${assetPath}digits/${sTens}.png`;
        secUnitsImg.src = `${assetPath}digits/${sUnits}.png`;
    }

    // 计时器功能
    function startTimer() {
        if (isRunning) return;

        isRunning = true;
        // 开始后，左侧显示 start.png (即 startBtn)
        pauseBtn.style.display = 'none';
        startBtn.style.display = 'block';

        timerId = setInterval(() => {
            if (currentTime > 0) {
                currentTime--;
                updateDisplay();
            } else {
                clearInterval(timerId);
                isRunning = false;
                playEndSound();

                if (isWorkMode) {
                    console.log('[Pomodoro] 工作模式结束, window.pomodoroOpen =', window.pomodoroOpen);
                    if (typeof window.updateTodoProgress === 'function') {
                        console.log('[Pomodoro] 准备更新任务进度: focus +30');
                        window.updateTodoProgress('focus', 30);
                    } else {
                        console.error('[Pomodoro] window.updateTodoProgress 未定义!');
                    }
                }
                
                // 结束后的处理：回到暂停状态展示 pause.png
                startBtn.style.display = 'none';
                pauseBtn.style.display = 'block';

                // 自动切换模式 (显著缩短延迟，从 2000ms 减少到 500ms，保留一点点时间给提示音和视觉缓冲)
                setTimeout(() => {
                    if (isWorkMode) {
                        setBreakMode();
                    } else {
                        setWorkMode();
                    }
                }, 500);
            }
        }, 1000);
    }

    // 暂停计时器
    function pauseTimer() {
        if (!isRunning) return;

        clearInterval(timerId);
        isRunning = false;
        // 暂停/未开始时，左侧展示 pause.png (即 pauseBtn)
        startBtn.style.display = 'none';
        pauseBtn.style.display = 'block';
    }

    // 重置计时器
    function resetTimer() {
        pauseTimer();
        currentTime = isWorkMode ? WORK_TIME : BREAK_TIME;
        updateDisplay();
        // 重置后也是展示 pause.png
        startBtn.style.display = 'none';
        pauseBtn.style.display = 'block';
    }

    // 设置为工作模式
    function setWorkMode() {
        if (isWorkMode) {
             // 如果已经是工作模式，且正在运行，不需要重置
             if (!isRunning) resetTimer();
             return;
        }
        isWorkMode = true;
        // 移动选中框背景并更新图片
        selectionBg.style.left = '57px'; 
        workModeBtn.src = `${assetPath}work_mode_selected.png`;
        breakModeBtn.src = `${assetPath}break_mode.png`;
        resetTimer();
    }

    // 设置为休息模式
    function setBreakMode() {
        if (!isWorkMode) {
            if (!isRunning) resetTimer();
            return;
        }
        isWorkMode = false;
        // 移动选中框背景并更新图片
        selectionBg.style.left = '118px';
        workModeBtn.src = `${assetPath}work_mode.png`;
        breakModeBtn.src = `${assetPath}break_mode_selected.png`;
        resetTimer();
    }

    // 播放结束提示音
    function playEndSound() {
        try {
            const audio = new Audio('data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA/+M4wAAAAAAAAAAAAEluZm8AAAAPAAAAAwAAAbAAkJCQkJCQkJCQkJCQkJDIyMjIyMjIyMjIyMjIyMj///////////////////8AAAAATGF2YzU4LjEzAAAAAAAAAAAAAAAAJAYqAAAAAAAAAbDZ0hL2AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/+MYxAANmAKyQUwQAhCaF0jJrBACSEJvXiMmBA6Ffj/68RkxIHQrhPkdEYIHQr/y6jiMmJA6FdX5HRGCB0K6vHLqOIyYkDoVvw6I//KHQrq6uQ6jiMmJA6FdXRxGTEgLzIVvw6jqhGCB0K346I//yh0K6urkOo6oRggdCt+HUdUI//KHQrfh1HVCMJAMA0ANA7HmYrAYDAYKbMBgMBgMBgFgMBgMBgMUsDAYDAYDKYDAYO7u7gYDAYO7u7u7U3d3d3dwMBgMHd3d//+MYxCUXW4rCGY94ABd3d3dwMBgMHd3AYDAYKWd3d3d3AYDAYKbMBgMBgMBgFgFgMBgMBgFgMBgMBgMEsDAYDAYDAYDAYDAYDAYDAYDAYDAYDJQDAYDAYDAYDAYDAYDAYDFQDAYDAYDAYGCgGAwGAwGAwGAhAAABERERCAgICAgJeXl5eXl5eXl5eUBAQEBRERERESAgICAl5eXl5eXl5QEBAQFEREREREREBKlVVqqqpAREREf/');
            audio.volume = 0.4;
            audio.play();
        } catch (e) {
            console.log('播放提示音失败', e);
        }
    }

    // 控制番茄钟显示/隐藏的函数
    window.showPomodoro = function() {
        console.log('[Pomodoro] showPomodoro called');
        // 保存原始状态
        if (typeof window.handleInfo !== 'undefined' && window.handleInfo) {
            if (typeof window.handleInfo.petState !== 'undefined') {
                prePomodoroPetState = window.handleInfo.petState;
                console.log('[Pomodoro] 保存进入前的宠物状态:', prePomodoroPetState);
                window.handleInfo.petState = 0;
            }
        }

        // 设置番茄钟打开标记，防止鼠标移动事件触发宠物移动
        window.pomodoroOpen = true;

        // 暂停主容器动画
        if (mainDiv) {
            mainDiv.style.animationPlayState = 'paused';
            mainDiv.style.height = '240px'; // 调整高度以适应新的番茄钟
        }

        // 隐藏宠物 
        if (petElement) {
            petOriginalDisplay = petElement.style.display || 'block';
            petElement.style.display = 'none';
        }

        // 显示番茄钟
        pomodoroContainer.style.display = 'flex';
        updateDisplay();
    };

    window.hidePomodoro = function() {
        console.log('[Pomodoro] hidePomodoro called');
        // 暂停计时器
        pauseTimer();

        // 隐藏番茄钟
        pomodoroContainer.style.display = 'none';

        // 清除番茄钟打开标记
        window.pomodoroOpen = false;

        // 恢复宠物显示
        if (petElement) {
            petElement.style.display = petOriginalDisplay;
        }

        // 恢复主容器动画和高度
        if (mainDiv) {
            mainDiv.style.height = '164px';
            mainDiv.style.animationPlayState = 'running';
        }

        // 恢复宠物正常状态
        if (prePomodoroPetState !== null) {
            console.log('[Pomodoro] 正在恢复进入前的宠物状态:', prePomodoroPetState);
            if (typeof window.handleInfo !== 'undefined' && window.handleInfo) {
                // 如果之前是睡觉状态 (10)，恢复到睡觉
                if (prePomodoroPetState === 10 && typeof window.back2Sleep === 'function') {
                    window.back2Sleep();
                } else {
                    window.handleInfo.petState = prePomodoroPetState;
                    // 根据恢复的状态决定是否播放移动动画
                    if (prePomodoroPetState === 5) { // 静止状态
                        if (typeof window.stopMove === 'function') {
                            window.stopMove();
                        }
                    } else if (prePomodoroPetState === 0) { // 行走状态
                        if (typeof window.playMove === 'function') {
                            window.playMove();
                        }
                    }
                }
            }
            prePomodoroPetState = null;
        } else if (typeof window.back2Normal === 'function') {
            console.log('[Pomodoro] 正在恢复宠物状态 (back2Normal)');
            window.back2Normal();
        }

        // 检查是否有待处理的成就动画 (来自 ui.js)
        if (typeof window.checkPendingAchievements === 'function') {
            console.log('[Pomodoro] 准备检查待处理成就...');
            // 只需要调用一次来启动链式展示
            window.checkPendingAchievements();
        }
    };

    window.togglePomodoro = function() {
        if (pomodoroContainer.style.display === 'none') {
            window.showPomodoro();
        } else {
            window.hidePomodoro();
        }
    };

    // 事件监听
    pauseBtn.addEventListener('click', startTimer);
    startBtn.addEventListener('click', pauseTimer);
    resetBtn.addEventListener('click', resetTimer);
    workModeBtn.addEventListener('click', setWorkMode);
    breakModeBtn.addEventListener('click', setBreakMode);
    closeBtn.addEventListener('click', () => {
        window.hidePomodoro();
    });

    // 键盘快捷键
    document.addEventListener('keydown', (e) => {
        if (pomodoroContainer.style.display === 'none') return;

        if (e.code === 'Space') {
            if (isRunning) {
                pauseTimer();
            } else {
                startTimer();
            }
            e.preventDefault();
        } else if (e.code === 'KeyR') {
            resetTimer();
        }
    });

    // 拖拽功能
    pomodoroContainer.addEventListener('mousedown', (e) => {
        if (e.target.classList.contains('btn')) return; // 按钮不触发拖拽
        
        autoPositionEnabled = false;
        isDragging = true;
        pomodoroContainer.classList.add('dragging');
        initialMouseX = e.clientX;
        initialMouseY = e.clientY;
        initialContainerX = pomodoroContainer.offsetLeft;
        initialContainerY = pomodoroContainer.offsetTop;
    });

    document.addEventListener('mousemove', (e) => {
        if (!isDragging) return;

        const x = initialContainerX + (e.clientX - initialMouseX);
        const y = initialContainerY + (e.clientY - initialMouseY);

        // 限制视口边界
        const maxX = window.innerWidth - pomodoroContainer.offsetWidth;
        const maxY = window.innerHeight - pomodoroContainer.offsetHeight;
        const newX = Math.min(Math.max(x, 0), maxX);
        const newY = Math.min(Math.max(y, 0), maxY);

        pomodoroContainer.style.left = `${newX}px`;
        pomodoroContainer.style.top = `${newY}px`;
    });

    document.addEventListener('mouseup', () => {
        if (isDragging) {
            autoPositionEnabled = true;
            isDragging = false;
            pomodoroContainer.classList.remove('dragging');
        }
    });

    // 初始化
    updateDisplay();
});
