// 配置相关函数

// 获取初始配置
function loadConfig() {
    fetch('init_config.json')
        .then(response => response.json())
        .then(data => {
            console.log(data);
            config_data = data;
        })
        .catch(error => {
            console.error('获取初始化配置错误：', error);
        });
}

// 插入或修改带有固定名称的keyframes
function setKeyframes(name, frames) {
    var styleSheets = document.styleSheets;

    for (var i = 0; i < styleSheets.length; i++) {
        try {
            // 尝试获取CSS规则
            var cssRules = styleSheets[i].cssRules || styleSheets[i].rules;
            let index = Array.from(cssRules).findIndex(rule => rule.name === name);

            // 如果找到了规则，我们就用新的keyframes文本替换它
            if (index !== -1) {
                styleSheets[i].deleteRule(index); // 删除旧的规则

                var keyframeText = `@keyframes ${name} ${frames}`;
                styleSheets[i].insertRule(keyframeText, index); // 在相同的位置插入新的规则
            }
        } catch (e) {
            console.warn('Cannot access rules from cross-origin stylesheet:', e);
        }
    }
}
