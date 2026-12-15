const assert = require('node:assert/strict');
const test = require('node:test');
require('./solution-policy.js');
require('./ai-service.js');

const path = 'app/templates/chart.html';
const task = '访问 Flask 页面，将生成的截图与预期图像对比。';
const region = [
  'var chart = echarts.init(document.getElementById("main"));',
  'var palette = ["#FFD700", "#B86C26", "rgba(250,250,250,0.5)"];',
  'var icons = { youth: "static/img/青少年.jpg" };',
  'var option = {',
  '  grid: { left: "3%", containLabel: true },',
  '  series: [{ type: "pie", radius: ["25%", "51%"], barWidth: 40, data: [5, 3, 1] }]',
  '};',
  'chart.setOption(option);'
].join('\n');
const code = '<script>\n/******** Begin ********/\n' + region + '\n/******** End ********/\n</script>';
const context = {editablePaths:[path],files:[{path,code}]};
const validate = (replacement, description = task) => globalThis.EhSolution.validate({
  plan:{kind:'Flask 图表',approach:'将真实数据注入原模板'},
  files:[{path,regions:[{index:1,code:replacement}],reason:'完成模板'}]
}, {context,task:description});

test('image comparisons allow original ECharts series to receive Jinja data', () => {
  const replacement = region.replace('[5, 3, 1]', '{{ scores | tojson }}').replace('left: "3%"', "left: '3%'");
  assert.match(validate(replacement).files[0].code, /scores \| tojson/);
});

test('image comparisons protect option values and existing palette order', () => {
  assert.throws(() => validate(region.replace('barWidth: 40', 'barWidth: 20')), /固定样式或资源路径发生改变/);
  assert.throws(() => validate(region.replace('#FFD700', '#FFFFFF')), /固定样式或资源路径发生改变/);
  assert.throws(() => validate(region.replace('0.5)', '0.1)')), /固定样式或资源路径发生改变/);
  assert.throws(() => validate(region.replace('"25%"', '"20%"')), /固定样式或资源路径发生改变/);
  assert.throws(() => validate(region.replace('containLabel: true', 'containLabel: false')), /固定样式或资源路径发生改变/);
  assert.throws(() => validate(region.replace('青少年.jpg', 'a.jpg')), /固定样式或资源路径发生改变/);
  assert.doesNotThrow(() => validate(region.replace('"25%", "51%"', "'25%', '51%',")));
  assert.doesNotThrow(() => validate(region.replace('barWidth: 40', 'barWidth: 20'), '将柱宽改为 20。'));
});

test('the AI contract requests chart preservation and retries a restyled response', async () => {
  let requests = 0;
  const reasons = [];
  const responses = [
    region.replace('青少年.jpg', 'a.jpg'),
    region.replace('[5, 3, 1]', '{{ scores | tojson }}')
  ];
  const result = await globalThis.EhAI.generate({key:'test-key'}, {task,code,file:path,context}, {
    async fetchImpl(url, options) {
      const request = JSON.parse(options.body);
      const input = JSON.parse(request.messages[1].content);
      assert.equal(input.output_contract[0].preserve_chart_style, true);
      const replacement = responses[requests++];
      return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({
        plan:{kind:'Flask 图表',approach:'补齐模板数据绑定'},
        files:[{path,regions:[{index:1,code:replacement}],reason:'写入图表数据'}]
      })}}]})};
    },
    onRetry: event => reasons.push(event.reason)
  });
  assert.equal(requests, 2);
  assert.match(reasons[0], /固定样式或资源路径发生改变/);
  assert.match(result.files[0].code, /scores \| tojson/);
});
