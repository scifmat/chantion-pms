// 项目跟进：前端只用于展示与二次确认提示，业务判定以服务端 trackingState.js 为准。
export const TRACK_STAGES = ['跟进中', '已结束']

export const TRACK_INTERNAL = {
  EVALUATING: '评估中',
  NOT_REGISTERED: '未报名',
  REGISTERED: '已报名',
  NOT_BID: '未投标',
  BID: '已投标',
  NOT_WON: '未中标',
  WON: '已中标',
  FLOATED: '已流标'
}

export const FOLLOWING_INTERNALS = [
  TRACK_INTERNAL.EVALUATING,
  TRACK_INTERNAL.NOT_REGISTERED,
  TRACK_INTERNAL.REGISTERED,
  TRACK_INTERNAL.NOT_BID,
  TRACK_INTERNAL.BID
]

export const ENDED_INTERNALS = [
  TRACK_INTERNAL.NOT_WON,
  TRACK_INTERNAL.WON,
  TRACK_INTERNAL.FLOATED
]

// 复盘表单严映射：按「阶段 + 内部动态」决定分类标题、选项、默认值与描述标题。
// 不再从 config_options.review_reason 读取；与后端 trackingState.REVIEW_FORMS 保持一致。
export const REVIEW_FORM_MAP = Object.freeze({
  evaluation: {
    '评估中': { title: '评估结论', options: ['准备投标', '放弃投标', '其它'], default: '其它', descriptionTitle: '具体描述' }
  },
  registration: {
    '已报名': { title: '报名决策依据', options: ['主动跟进', '客户邀约', '同行推荐', '其它'], default: '其它', descriptionTitle: '具体描述' },
    '未报名': { title: '报名决策依据', options: ['资质不符', '预算太低', '精力/排期不足', '客户关系不到位', '其它'], default: '其它', descriptionTitle: '具体描述' }
  },
  bidding: {
    '已投标': { title: '投标决策依据', options: ['方案达标', '价格有优势', '客户关系稳固', '其它'], default: '其它', descriptionTitle: '具体描述' },
    '未投标': { title: '投标决策依据', options: ['技术不达标(废标)', '主动放弃(陪标/利润低)', '标书制作超时', '其它'], default: '其它', descriptionTitle: '具体描述' }
  },
  result: {
    '已中标': { title: '中标经验', options: ['价格优势', '技术领先', '商务条款契合', '客户关系好', '其它'], default: '其它', descriptionTitle: '具体描述' },
    '未中标': { title: '丢标原因', options: ['价格劣势', '技术不达标', '商务条款不符', '对手有内定', '其它'], default: '其它', descriptionTitle: '具体描述' },
    '已流标': { title: '流标原因', options: ['甲方需求变更', '预算调整', '有效投标人不足', '项目终止', '其它'], default: '项目终止', descriptionTitle: '具体描述' }
  }
})

const FALLBACK_REVIEW_FORM = Object.freeze({
  title: '复盘分类', options: ['其它'], default: '其它', descriptionTitle: '具体描述'
})

/** 取当前节点 + 内部动态对应的复盘表单配置，永不返回 undefined。 */
export function reviewForm(stageKey, internal) {
  const byInternal = REVIEW_FORM_MAP[stageKey] || {}
  return byInternal[internal] || FALLBACK_REVIEW_FORM
}

export function categoryOptions(stageKey, internal) {
  return reviewForm(stageKey, internal).options
}
export function categoryTitle(stageKey, internal) {
  return reviewForm(stageKey, internal).title
}
export function categoryDefault(stageKey, internal) {
  return reviewForm(stageKey, internal).default
}
export function descriptionTitle(stageKey, internal) {
  return reviewForm(stageKey, internal).descriptionTitle
}

/** 跟进状态由内部动态单方面推导，禁止人工手选，避免与客观状态打架。 */
export function stageForInternal(internal) {
  return FOLLOWING_INTERNALS.indexOf(internal) >= 0 ? '跟进中' : '已结束'
}

export const ALL_INTERNALS = FOLLOWING_INTERNALS.concat(ENDED_INTERNALS)

export const REVIEW_REQUIRED_INTERNALS = [
  TRACK_INTERNAL.NOT_REGISTERED,
  TRACK_INTERNAL.NOT_BID,
  TRACK_INTERNAL.NOT_WON,
  TRACK_INTERNAL.FLOATED
]

export const STATUS_RANK = {
  '意向公示': 0,
  '正在招标': 1,
  '完成招标': 2,
  '终止招标': 2
}

export function needsReview(internal) {
  return REVIEW_REQUIRED_INTERNALS.indexOf(internal) >= 0
}

/** 客观状态倒退或完成↔终止互换：跟进复盘会被归档、内部动态会重算。 */
export function isResetSwitch(from, to) {
  const a = STATUS_RANK[from]
  const b = STATUS_RANK[to]
  if (a === undefined || b === undefined) return false
  if (b < a) return true
  return a === 2 && b === 2 && from !== to
}
