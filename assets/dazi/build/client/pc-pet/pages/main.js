// 主文件 - 初始化和启动

// 获取初始配置
fetch('init_config.json')
    .then(response => response.json())
    .then(data => {
        console.log(data);
        config_data = data;
    })
    .catch(error => {
        console.error('获取初始化配置错误：', error);
    });

// 初始化事件监听
initEventListeners();

// 初始化任务进度
initTodoProgress().then(() => {
    // 启动每30分钟随机展示特殊图片的定时器
    startRandomSpecialDisplay();
});

// 启动互动超时
interactiveTimeout();