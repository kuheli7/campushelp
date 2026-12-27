export type Topic = { id: string; name: string; course: string; words: string[] }

/** Each topic lists the different words students use, so requests match by idea and not by exact wording. */
export const TOPICS: Topic[] = [
  { id: 'normal', name: 'Database normalisation', course: 'Databases', words: ['normalisation', 'normalization', '3nf', '2nf', 'bcnf', 'normal form', 'transitive dependency', 'functional dependency'] },
  { id: 'joins', name: 'SQL joins', course: 'Databases', words: ['join', 'joins', 'sql', 'outer join', 'inner join'] },
  { id: 'recursion', name: 'Recursion', course: 'Programming', words: ['recursion', 'recursive', 'base case', 'call stack'] },
  { id: 'pointers', name: 'Pointers in C', course: 'Programming', words: ['pointer', 'pointers', 'dereference', 'memory address', 'malloc'] },
  { id: 'dp', name: 'Dynamic programming', course: 'Algorithms', words: ['dynamic programming', 'memoization', 'memoisation', 'knapsack', 'overlapping subproblems'] },
  { id: 'graphs', name: 'Graph search', course: 'Algorithms', words: ['bfs', 'dfs', 'dijkstra', 'graph search', 'shortest path'] },
  { id: 'bayes', name: 'Bayes’ theorem', course: 'Statistics', words: ['bayes', 'conditional probability', 'posterior', 'prior probability'] },
  { id: 'hypothesis', name: 'Hypothesis testing', course: 'Statistics', words: ['hypothesis', 'p-value', 'p value', 't-test', 'null hypothesis'] },
  { id: 'integration', name: 'Integration by parts', course: 'Calculus', words: ['integration', 'integral', 'by parts', 'antiderivative'] },
  { id: 'elasticity', name: 'Price elasticity', course: 'Economics', words: ['elasticity', 'demand curve', 'price elasticity', 'inelastic'] },
]
export const topicById = Object.fromEntries(TOPICS.map((t) => [t.id, t])) as Record<string, Topic>

const has = (text: string, word: string) => new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(text)

export function findTopic(text: string): Topic | null {
  const t = text.toLowerCase()
  let best: Topic | null = null
  let score = 0
  for (const topic of TOPICS) {
    const s = [...topic.words, topic.name.toLowerCase()].filter((w) => has(t, w)).reduce((n, w) => n + w.length, 0)
    if (s > score) { best = topic; score = s }
  }
  return best
}
