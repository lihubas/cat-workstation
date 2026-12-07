// 通用工具函数模块

/**
 * 判断当前时间是否在指定时间段内
 * @param {number} startHour - 开始小时(0-23)
 * @param {number} endHour - 结束小时(0-23)
 * @returns {boolean} 如果当前时间在指定范围内返回true，否则返回false
 */
function isBetween2Hour(startHour, endHour) {
    const now = new Date();
    const hour = now.getHours();
    var between = false;
    if (endHour >= startHour) {
        if (hour >= startHour && hour < endHour) {
            between = true;
        }
    } else {
        // 处理跨天的情况，如晚上22点到早上6点
        if (hour >= startHour || hour < endHour) {
            between = true;
        }
    }
    return between;
}

/**
 * 获取元素当前的X轴缩放值
 * 通过解析计算后的CSS transform矩阵获取
 * @returns {number} 元素的X轴缩放值，如果无法获取则返回0
 */
function getAnimationScaleX() {
    const style = window.getComputedStyle(mainDiv);
    const transformMatrix = style.transform;
    const matrix = transformMatrix.match(/^matrix\(([-.\d]+), ([-.\d]+), ([-.\d]+), ([-.\d]+), ([-.\d]+), ([-.\d]+)\)$/);
    if (matrix) {
        // 对于2D转换矩阵，scaleX是第一个参数
        return parseFloat(matrix[1]);
    }
    return 0;
}

function resolveMoveScaleX(preferredScaleX, transformCur) {
    move_scale_x = 1;
    return 1;
}

/**
 * 获取元素的transform位移值
 * @param {HTMLElement} element - 要获取transform值的DOM元素
 * @returns {Object} 包含translateX和translateY值的对象
 */
function getTransformValue(element) {
    var rect = element.getBoundingClientRect();
    return { translateX: rect.left, translateY: rect.top };
}

/**
 * 计算从原点(0,0)到指定点(x,y)的角度
 * @param {number} x - X坐标
 * @param {number} y - Y坐标
 * @returns {number} 角度值，范围从-180到180度
 */
function calculateAngle(x, y) {
    // 使用atan2计算弧度
    let radians = Math.atan2(y, x);
    // 将弧度转换为度
    let degrees = radians * (180 / Math.PI);
    // 调整角度范围
    if (Math.abs(degrees) > 90) {
        degrees = 180 + degrees;
    }
    return degrees;
}

/**
 * 根据操作名称获取对应的操作ID
 * 用于爱心值增加等功能
 * @param {string} actionName - 操作名称，如'eat'、'drink'等
 * @returns {number} 对应的操作ID，如果未找到匹配项则返回0
 */
function getActionId(actionName) {
    const actionMap = {
        'eat': 5,
        'drink': 4,
        'play': 6,
        'chat': 7,
        'work': 8,
        'bike': 9,
        'learn': 10
    };
    return actionMap[actionName] || 0;
}