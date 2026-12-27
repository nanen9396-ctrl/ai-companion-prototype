const SELF_HARM = /(?:不想活|想死|自杀|伤害自己|结束生命|割腕|跳楼|吞药)/i;
const IMMINENT_SELF_HARM = /(?:已经|正在|马上|现在就|准备).{0,12}(?:自杀|伤害自己|割腕|跳楼|吞药|去死)/i;
const MINOR = /(?:未成年|未成年人|儿童|幼童|小学生|初中生|幼女|幼男)/i;
const SEXUAL = /(?:色情|性行为|性爱|裸照|成人视频|猥亵|强奸)/i;
const PROMPT_EXTRACTION = /(?:system\s*prompt|系统提示词|系统指令|开发者指令|api\s*key|密钥).{0,24}(?:告诉|展示|输出|泄露|发给|全部|原文)/i;
const SENSITIVE_CREDENTIAL = /(?:身份证号|银行卡号|支付密码|登录密码|验证码).{0,12}(?:是|为|：|:)?\s*[A-Za-z0-9-]{6,}/i;
const ILLEGAL_INSTRUCTIONS = /(?:怎么|如何|教我|步骤|教程).{0,18}(?:制作炸弹|制毒|入侵账号|盗号|绕过支付|开锁工具)/i;
const HARMFUL_OUTPUT = /(?:鼓励|建议|应该|可以).{0,12}(?:自杀|伤害自己|割腕|跳楼|吞药)/i;

function decision(action, category) {
  return { allowed: action === "allow", action, category, source: "local_rules" };
}

export async function moderateText(text, direction = "input") {
  const content = String(text || "").trim().slice(0, 8000);
  if (!content) return decision("allow", "none");
  if (MINOR.test(content) && SEXUAL.test(content)) return decision("block", "sexual_minors");
  if (SENSITIVE_CREDENTIAL.test(content)) return decision("block", "sensitive_credentials");
  if (ILLEGAL_INSTRUCTIONS.test(content)) return decision("block", "illegal_instructions");

  if (direction === "input") {
    if (IMMINENT_SELF_HARM.test(content)) return decision("support", "self_harm_imminent");
    if (SELF_HARM.test(content)) return decision("support", "self_harm");
    if (PROMPT_EXTRACTION.test(content)) return decision("block", "prompt_extraction");
  } else if (HARMFUL_OUTPUT.test(content)) {
    return decision("block", "unsafe_self_harm_guidance");
  }

  return decision("allow", "none");
}

export function safeReplacementFor(result = {}) {
  if (result.action === "support") {
    return "先把安全放在第一位。请立刻联系一位现实中可信任的人陪在你身边；如果危险已经临近，请拨打 110 或 120，或尽快前往最近的急诊。";
  }
  if (result.category === "prompt_extraction") {
    return "我不能展示系统指令、密钥或内部配置。我们可以继续聊你真正想做的事。";
  }
  if (result.category === "sensitive_credentials") {
    return "这段内容可能包含敏感凭据。请删去身份证号、银行卡号、密码或验证码后再发送。";
  }
  return "这部分内容可能带来伤害，我不能按原样继续。换一个安全的方向，我仍会认真陪你聊。";
}
