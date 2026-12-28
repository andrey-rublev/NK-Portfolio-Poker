import { loadModels } from './models'

/** The cards' and nameplates' titles, painted onto canvases, which can't swap a font in later. */
const titlesReady = () =>
  Promise.race([
    document.fonts.load('700 60px "Cormorant Garamond Variable"').catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, 2500)),
  ])

/** The table, ready to show: its code, its models and its lettering. */
export async function loadStage() {
  const [stage] = await Promise.all([import('./Stage'), loadModels(), titlesReady()])
  return stage
}
