const assert = require('node:assert/strict');
const test = require('node:test');
require('./context-utils.js');

const context = globalThis.EhContext;

test('uses the time limit shown by the platform for long Spark evaluations', () => {
  assert.equal(context.evaluationWait('本关最大执行时间：300秒'), 345000);
  assert.equal(context.evaluationWait('本关最大执行时间: 60 秒'), 180000);
  assert.equal(context.evaluationWait('本关最大执行时间：99999秒'), 600000);
  assert.equal(context.evaluationWait('无时间信息'), 180000);
});

test('prepares offline Maven commands only for a recognized Spark project', () => {
  const project = context.sparkProject('step4/src/main/java/Example.scala', 'import org.apache.spark.sql.SparkSession');
  assert.equal(project, 'step4');
  const commands = context.mavenCommands(project);
  assert.match(commands.probe, /^cd \/data\/workspace\/myshixun\/step4 && test -f pom\.xml && timeout 120 mvn -o /);
  assert.match(commands.configure, /grep -qxF -e "-o" -e "--offline" \.mvn\/maven\.config/);
  assert.match(commands.configure, />> \.mvn\/maven\.config/);
  assert.equal(context.sparkProject('step4/src/main/java/Example.scala', 'object Example {}'), null);
  assert.equal(context.sparkProject('../step4/src/main/java/Example.scala', 'import org.apache.spark.sql.SparkSession'), null);
  assert.equal(context.mavenCommands('step4; pwd'), null);
});

test('distinguishes timeout, dependency download and CSV tail differences', () => {
  const text = actual => ({tests:[{result:false,actual}]});
  assert.equal(context.sparkDiagnosis(text('代码评测超时!本关限定时间为:300s')).kind, 'timeout');
  assert.equal(context.sparkDiagnosis({}, '[INFO] Downloading from repo: commons-codec/maven-metadata.xml').kind, 'maven');
  assert.equal(context.sparkDiagnosis({}, 'Cannot access central in offline mode and the artifact has not been downloaded').kind, 'cache');
  assert.equal(context.sparkDiagnosis({}, '[INFO] BUILD SUCCESS').kind, 'built');
  const example = {
    result:false,
    expected:'查看后10行数据：\na,b,NA\n270450',
    actual:'查看后10行数据：\nb,a,NA\n270450\n'
  };
  assert.equal(context.sparkDiagnosis({tests:[example]}).kind, 'order');
  assert.equal(context.sparkDiagnosis({tests:[{...example,truncated:{actual:true}}]}), null);
  assert.equal(context.sparkDiagnosis({tests:[{...example,actual:example.expected+'\n'}]}), null);
  assert.equal(context.sparkDiagnosis({tests:[{...example,actual:example.actual.replace('270450','270449')}]}), null);
});
