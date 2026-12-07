// DOM 元素
var petChat = document.getElementById('petChat');
var petChatText = document.getElementById('petChatText');
var pet = document.querySelector('#pet');
var rootDiv = document.getElementById('root');
var mainDiv = document.getElementById('main_div');
var petImg = document.getElementById('pet_img');
var rightChat = document.getElementById('rightChat');
var chatInfo = document.getElementById('chatInfo');
var chatSetting = document.getElementById('chatSetting');
var auth = document.getElementById('auth');
var $petInfo = document.getElementById('petInfo');
var $userInfo = document.getElementById('userInfo');

// 图片前缀
var img_prefix_src = './build/client/pc-pet/assets/';
console.log('[Boot] img_prefix_src =', img_prefix_src);

try {
    const imgObserver = new MutationObserver(function(mutations) {
        mutations.forEach(function(m) {
            if (m.attributeName === 'src') {
                console.log('[Image] petImg.src changed =>', petImg.src, 'petState=', handleInfo.petState);
            }
        });
    });
    imgObserver.observe(petImg, { attributes: true, attributeFilter: ['src'] });
    petImg.addEventListener('load', function() {
        console.log('[Image] petImg load:', petImg.src);
    });
    petImg.addEventListener('error', function() {
        console.error('[Image] petImg error:', petImg.src);
    });
} catch (e) {
    console.error('[Image] observer init failed:', e);
}

// 宠物状态
var pet_acc = '';

// 动画相关变量
var keyframe1 = 'pet-move';
var keyframe2 = 'pet-move-down';
var keyframe3 = 'pet-move-fast';
var keyframe4 = 'pet-move-chase';
var move_left_X = -54;
var move_right_X = window.innerWidth - 174;
var move_init_Y = 0;
var move_scale_x = -1;

// 初始化 move_init_Y
window.addEventListener('DOMContentLoaded', function() {
    move_init_Y = mainDiv.getBoundingClientRect().top;
});

// 鼠标位置
var mouse_pos = {
    x: 0,
    y: 0
};

// 宠物移动起始点
var pet_move_start_point = {
    mouse: {},
    pet: {},
    transx: 0,
    transy: 0,
    transformText: ''
};

// 宠物状态信息
//0 行走状态 1 吃饭/喝水/玩耍/聊天增加爱心状态 2 按下状态 3 拖拽状态
//4 下落状态 5 静止状态 6 pop显示状态 7 追逐鼠标状态 8 掉落很痛状态
//9 加速状态 10 睡觉状态 11 特殊成就展示状态
var changeinfo = {
    petState: 0
};

var handler = {
    set: function(target, key, value) {
        if (key === 'petState') {
            var oldVal = target[key];
            console.log('[State] petState:', oldVal, '=>', value);
        }
        target[key] = value;
        if (value === 0 && chaseInfo && chaseInfo.running) {
            // 状态变更逻辑
        }
        return true; // 表示成功
    }
};

var handleInfo = new Proxy(changeinfo, handler);

// 设置状态
var settingState = 1; // 1:行走 2:静止

// 面板状态
var panelOpen = false;
var rightPanel = false;
var inPet = false;

// 超时变量
var hasActionTimeout1 = null; // 3个小时
var hasActionTimeout2 = null; // 6个小时
var hasActionTimeout3 = null; // 12个小时
var actionTimeout = null;
var popTimeout = null;
var speedTimeout = null;
var sleepInterval = null;
var downTimeout = null;
var hurtTimeout = null;
var stopPlayTimeout = null;
var chaseTimeout = null;
var chaseInterval = null;
var chasedTimeout = null;
// 面板和任务挂起标记
var panelOpenId = null;
var pendingChat = false;
var pendingPlayChase = false;

// UI 状态
var popShow = false;
var popIn = false;
var showMorText = false;
var iconShow = false;

// 追逐信息
var chaseInfo = {
    startX: 0,
    startY: 0,
    chaseStartX: 0,
    chaseStartY: 0,
    curX: 0,
    curY: 0,
    catchd: false,
    running: false,
    w: 0,
    h: 0
};

// 按键列表
var keyList = [8, 9, 13, 16, 17, 32];

// 配置数据
var config_data = {};

// 元素矩形
var divRect = null;
