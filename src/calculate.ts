import {t} from './i18n';
export function calculate(expression:string):number{
  const tokens=expression.match(/\d*\.?\d+(?:e[+-]?\d+)?|[()+\-*/%^]/gi)??[];
  if(tokens.join('')!==expression.replace(/\s/g,'')||!tokens.length)throw new Error(t("无效表达式"));let index=0;
  const atom=():number=>{const token=tokens[index++];if(token==='+')return atom();if(token==='-')return -atom();if(token==='('){const value=sum();if(tokens[index++]!==')')throw new Error(t("括号不匹配"));return value;}const value=Number(token);if(!Number.isFinite(value))throw new Error(t("无效数字"));return value;};
  const power=():number=>{const value=atom();return tokens[index]==='^'?(index++,value**power()):value;};
  const product=():number=>{let value=power();while(['*','/','%'].includes(tokens[index])){const op=tokens[index++],right=power();value=op==='*'?value*right:op==='/'?value/right:value%right;}return value;};
  const sum=():number=>{let value=product();while(['+','-'].includes(tokens[index])){const op=tokens[index++],right=product();value=op==='+'?value+right:value-right;}return value;};
  const value=sum();if(index!==tokens.length||!Number.isFinite(value))throw new Error(t("无法计算"));return value;
}
