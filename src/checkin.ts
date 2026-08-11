export const dailyQuotes = [
  '今天留下的一点痕迹，会成为明天继续前进的理由。',
  '不必一次走得很远，只要今天没有停在原地。',
  '把模糊的问题写下来，答案就已经开始靠近。',
  '认真度过的普通一天，也值得被好好收藏。',
  '学习不是追赶别人，而是让昨天的自己多一盏灯。',
  '愿今天读过的每一页，都在未来某处回应你。',
  '慢慢积累也很好，书房里的光从来不催促人。',
]

export function localDateKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function dateFromKey(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

export function addLocalDays(value: string, amount: number) {
  const date = dateFromKey(value)
  date.setDate(date.getDate() + amount)
  return localDateKey(date)
}

export function monthKey(date = new Date()) {
  return localDateKey(date).slice(0, 7)
}

export function dailyQuote(dateKey: string) {
  const seed = Array.from(dateKey).reduce((total, character) => total + character.charCodeAt(0), 0)
  return dailyQuotes[seed % dailyQuotes.length]
}

export function checkInStats(dates: string[], today = localDateKey(), visibleMonth = today.slice(0, 7)) {
  const unique = Array.from(new Set(dates)).sort()
  const checked = new Set(unique)
  let cursor = checked.has(today) ? today : addLocalDays(today, -1)
  let currentStreak = 0
  while (checked.has(cursor)) {
    currentStreak += 1
    cursor = addLocalDays(cursor, -1)
  }

  let longestStreak = 0
  let run = 0
  let previous = ''
  for (const date of unique) {
    run = previous && addLocalDays(previous, 1) === date ? run + 1 : 1
    longestStreak = Math.max(longestStreak, run)
    previous = date
  }
  return {
    checkedToday: checked.has(today),
    currentStreak,
    longestStreak,
    monthCount: unique.filter(date => date.startsWith(visibleMonth)).length,
  }
}

export type CalendarDay = {
  key: string
  day: number
  inMonth: boolean
  checked: boolean
  today: boolean
  future: boolean
}

export function calendarDays(year: number, monthIndex: number, dates: string[], today = localDateKey()): CalendarDay[] {
  const first = new Date(year, monthIndex, 1, 12)
  const mondayOffset = (first.getDay() + 6) % 7
  const start = new Date(year, monthIndex, 1 - mondayOffset, 12)
  const checked = new Set(dates)
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    const key = localDateKey(date)
    return { key, day: date.getDate(), inMonth: date.getMonth() === monthIndex, checked: checked.has(key), today: key === today, future: key > today }
  })
}
