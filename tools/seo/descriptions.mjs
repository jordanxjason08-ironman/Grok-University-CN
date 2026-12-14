// Short editorial descriptions of the published lessons, keyed by stable slugs.
// New lessons fall back to an excerpt rather than inheriting a neighbouring summary.
const summaries = {
  'intro-to-ai-models': '同一个问题为什么会得到不同的回答？通过 API 调用的例子理解模型生成结果的概率性，并根据输入类型、成本和速度选择模型。',
  'spotting-hallucinations': '了解 AI 模型为什么会编造听起来合理的答案，练习识别代码中的模型幻觉，并判断哪些结果需要另外核实。',
  'how-usage-is-measured': '理解 Token 如何衡量模型用量，区分输入、输出和费用，了解流式输出为什么能让你在回答生成时开始阅读。',
  'what-the-model-can-see': '模型能看到哪些信息？检查上下文窗口里的对话和资料，理解工作记忆的容量限制，以及这些限制怎样影响回答。',
  'letting-the-model-act': '从工具定义到实际执行，了解应用如何让 AI 模型调用外部工具、传递参数并获取结果，以及调用会增加哪些成本。',
  'tools-in-a-loop': '了解智能体如何反复调用工具、读取结果并决定下一步。结合实际工作，判断哪些任务适合交给智能体连续执行。',
  'working-with-agents': '理解编程智能体的运行框架，练习写清提示词、管理代码上下文，并在任务范围开始扩大时及时调整方向。',
  'understanding-your-codebase': '用智能体搜索、语义搜索和 Explore 子智能体梳理代码库。学习怎样提问、阅读架构图，在修改前理解相关模块。',
  'developing-features': '从功能计划和设计稿出发，让编程智能体配合测试驱动开发，把设计落实到代码，并用可验证的结果检查功能。',
  'finding-and-fixing-bugs': '比较两种调试思路，学习怎样让多个模型并行分析问题，并用运行时数据验证智能体提出的修复。',
  'reviewing-and-testing-code': '从提交前的自查到同事审查，了解如何用 Bugbot 检查拉取请求、让智能体编写测试，并用云端智能体扩大测试范围。',
  'customizing-agents': '区分规则、技能和 MCP 的作用。为编程智能体提供长期要求、按需加载的操作步骤和外部工具，把常用流程保存下来。',
  'putting-it-all-together': '通过一个完整示例串联代码库分析、功能规划、边界用例调试和代码审查，最后把可重复使用的经验写成规则。',

  'choose-the-work-youll-hand-to-your-agents': '回顾一次顺利完成的任务，找出你经常要重复解释的要求，再从待办列表中挑选一项适合交给智能体的工作。',
  'check-what-fills-your-agents-context-window': '在 Grok Build 中检查上下文占用，读懂用量圆环，精简无关信息，并了解自动压缩上下文的作用。',
  'point-each-agent-at-the-context-it-needs': '练习用 @ 引用为智能体补充相关文件和资料，并通过 Chats 复用其他智能体已经完成的成果。',
  'start-a-new-agent-when-context-grows': '判断何时该启动新的智能体，练习整理正在进行的任务，让接手的智能体从合适的位置继续工作。',
  'choose-between-a-rule-and-a-skill': '规则适合记录长期要求，技能适合保存可复用的操作步骤。通过实际任务判断同一条指令应该放在哪里。',
  'turn-an-instruction-you-repeat-into-a-skill': '用 /create-skill 把反复使用的指令写成个人技能，调整技能描述，并在真实任务中检查它能否正确触发。',
  'share-a-skill-with-your-team-from-the-repo': '把个人技能移到项目代码仓库，选择共享范围并合并改动，让团队能一起使用，同时用项目规则记录强制要求。',
  'connect-only-the-mcp-servers-your-workflow-needs': '按工作需要选择 MCP 服务，检查组织允许的操作，观察智能体调用了哪些工具，并排查连接失败的原因。',
  'package-your-teams-tool-workflow-as-a-plugin': '梳理团队插件需要包含的工具和工作流程，学习在 Marketplace 查找、安装插件并运行它提供的流程。',
  'choose-how-to-split-a-task-across-agents': '区分相互依赖和可以并行推进的步骤，把独立工作分给多个智能体，避免同时修改同一份文件。',
  'set-up-a-plan-and-subagents-before-you-launch': '在多智能体任务开始前写出分工计划，为专业工作配置子智能体，并把任务拆分方法整理成调度技能。',
  'run-a-task-with-multitask-and-review-the-result': '在 Grok Build 中用 /multitask 启动多智能体任务，跟踪各项工作的进度，审查合并结果并改进分工。',

  'what-is-grok-build': '从一条提示词跟踪到一次代码变更，了解 Grok Build 如何在代码库里执行任务，以及怎样选择合适的求助方式。',
  'find-the-work-an-agent-can-do-for-you': '沿软件开发流程找出适合智能体的工作，为第一个任务明确完成标准，再判断哪些步骤适合拆给多个智能体。',
  'open-a-codebase-you-know-in-grok-build': '选择适合自己的开发环境，用 Grok Build 的本地智能体打开一个熟悉的代码库，并让它尝试启动应用。',
  'choose-ai-assisted-or-agent-first-work': '一项开发任务该自己写代码，还是交给智能体执行？比较两种工作方式，按照任务特点决定自己参与到什么程度。',
  'give-the-agent-what-it-needs-to-do-good-work': '学习向 Grok Build 提供完成任务所需的四项输入，跟踪执行过程，并根据事先说明的预期结果进行核对。',
  'match-the-mode-to-the-task': '比较 Grok Build 的 Ask、Plan、Debug 和直接开发方式，按提问、规划、排错或修改代码的需要选择模式。',
  'review-steer-and-rewind-the-agents-changes': '学习何时让智能体暂停、怎样调整执行方向、接受前如何审查代码差异，以及如何通过检查点撤回改动。',
  'let-auto-pick-the-model-for-each-task': '在 Grok Build 中比较 Auto 和手动选择模型的工作方式，练习把一次任务的模型选择交给 Auto。',
  'set-rules-so-the-agent-follows-your-standards': '把开发标准写成智能体规则，选择个人或项目范围，测试规则是否生效，并了解组织已有的规则配置。',
  'connect-tools-with-mcp-and-track-work-in-canvas': '通过 MCP 为 Grok Build 的智能体接入所需工具，再用 Canvas 跟踪任务进展和产出。',
  'work-within-your-organizations-controls': '辨认日常使用 Grok Build 时遇到的组织限制，了解哪些操作可以直接执行、哪些需要先确认组织的管理要求。',
  'complete-a-real-task-from-prompt-to-approved-changes': '跟随开发者完成一次修复，再选一项自己的任务，从写出提示词、检查结果到审查代码变更，走完整个流程。',

  'set-up-your-chief-of-staff-first': '先设置一个统一接收营销请求的主 Bot，确定它需要了解的工作背景，以及哪些事情必须先向你询问。',
  'split-your-launch-into-bot-jobs': '把一次营销发布拆分成职责明确的 Bot 任务，理清各项成果应该交给谁、用在哪里，以及何时需要你审阅。',
  'connect-your-marketing-stack-to-bots': '在已连接的应用与云电脑之间选择合适的方式，明确每个工具需要产出什么，只接入本次营销发布要用的工具。',
  'add-and-customize-1-marketing-template': '为一项营销任务选用 Bot 模板，完成初始设置、定制长期说明，并从小任务开始检查和纠正结果。',
  'try-it-start-your-chief-of-staff': '动手设置总协调 Bot，确认哪个是主 Bot，再向它说明哪些决定需要先向你询问。',
  'find-positioning-gaps-against-competitors': '让市场研究助手对照你的产品和竞品，为定位缺口提供证据，并把分析结果交给后续工作使用。',
  'turn-doc-comments-into-a-revised-brief': '把共享文档中的反馈整理成修改要求，让 Bot 修订营销简报，再并排比较前后版本，检查评论有没有落实。',
  'build-the-page-and-paused-ad-shell': '从已确认的营销任务说明生成页面和暂停投放的广告草稿，在发布或产生支出之前分别检查两份成果。',
  'make-the-call-from-a-campaign-readout': '让 Bot 汇总上周的营销活动数据，把复盘报告设成例行任务，再依据报告决定下一步行动。',
  'try-it-find-your-positioning-gaps': '以自己的产品网站为例，向市场调研智能体询问竞品和定位缺口，检查结果并补充它遗漏的信息。',
  'try-it-revise-a-real-brief': '连接共享文档，使用产品营销 Bot 和一份真实简报，完成从文档评论到修订版本的一轮练习。',
  'run-campaigns-through-1-project-manager-bot': '从亲自协调营销活动过渡到使用项目经理 Bot，学习如何交接请求、分派工作并集中查看进度。',
  'triage-your-ops-queue-with-bots': '为日常运营设置接收任务的 Bot，让总协调 Bot 分派工作，逐份检查草稿后再决定能否继续执行。',
  'guard-spend-publishing-and-sends': '为营销活动中的支出、发布和发送操作设置审批规则，检查团队与企业控制项，判断哪些动作可以放行。',
  'try-it-hand-off-1-real-campaign': '用一次实际营销活动练习交接网站运营、广告和分析工作，检查项目经理 Bot 的协调结果，并保留支出和发布审批。',

  'meet-grok-bot': '了解 Grok Bot 是什么，安装并登录后，认识它如何通过已连接的应用和云电脑完成工作，以及何时需要操作审批。',
  'set-up-your-primary-bot': '设置主 Bot，安排它主动联系你。学习把临时请求交给主 Bot，并判断哪些较大的任务应交给专用 Bot。',
  'decide-when-to-use-a-focused-bot': '如何判断一项工作已经超出主 Bot 的职责？从一项真实任务出发，练习为持续性工作选择专用 Bot。',
  'create-a-focused-bot': '为一项具体工作创建专用 Bot，像向新同事交代任务一样，说明它的职责、所需资料和预期成果。',
  'point-the-bot-at-your-work': '为 Bot 连接工作所需的工具，指定资料来源和成果保存位置，把需要长期遵守的偏好写进任务说明。',
  'finish-one-real-task-end-to-end': '把一个真实请求写成能够完成的任务，在执行过程中回答澄清问题、调整方向，最后审阅 Bot 交付的成果。',
  'write-standing-preferences-that-stick': '把一次反馈转成 Bot 可以长期使用的规则，再通过后续任务确认它有没有记住并执行你的偏好。',
  'turn-a-workflow-into-a-skill': '挑选值得重复使用的工作流程，把操作步骤保存成 Grok Bot 技能，再用一项具体任务练习调用它。',
  'create-a-routine-that-runs-alone': '学习何时选择定时触发、何时按事件触发，并在 Grok Bot 中创建、审查和暂停例行任务。',
  'build-a-small-specialist-roster': '添加第二个专用 Bot，整理一份简明的团队分工表，明确不同请求应该交给哪一个 Bot 处理。',
  'add-connected-apps-and-accounts': '根据每项工作的实际需要连接应用和账号，检查连接是否生效，并在排查问题时避免暴露机密信息。',
  'finish-jobs-without-a-connected-app': '应用无法直接连接时，了解怎样用云电脑继续任务、何时需要人工操作，以及怎样与 Bot 共享会话。',
  'keep-work-moving-from-mobile': '在手机上审阅 Bot 的工作、调整任务方向，并管理已经设置的例行任务。',
  'set-allow-and-ask-rules': '用日常语言写清 Bot 可以自行执行的操作和必须询问的操作，给会影响外部人员或系统的修改留出审查机会。',
  'test-a-workflow-before-you-trust-it': '先定义测试用例，再让 Bot 执行工作流程。记录执行过程中的遗漏，补上检查步骤后重新验证。',
  'share-a-bot-with-your-team': '和同事共享 Bot 之前，检查应该保留的团队说明和不应分享的个人内容，再把可复用的工作交给团队。'
}

export function describeLesson(course, lesson, body, minutes) {
  switch (lesson.kind) {
    case 'article': return course.description
    case 'replay': return '《' + course.title + '》中文录像，' + minutes + '。' + course.description
    case 'quiz': return '用本站编写的单选题回顾《' + course.title + '》。完成后可查看解析，成绩仅保存在中文站，不计入原站认证。'
    case 'guide': return '《' + course.title + '》的本站中文导读与动手练习。' + course.description
    case 'lesson':
      if (course.type === 'Recorded webinar') return '《' + course.title + '》课程笔记。' + course.description
      if (Object.hasOwn(summaries, lesson.slug)) return summaries[lesson.slug]
      return '《' + course.title + '》' + lesson.title + '。' + body.slice(0, 86)
    default: throw new Error('Unknown public lesson type')
  }
}
