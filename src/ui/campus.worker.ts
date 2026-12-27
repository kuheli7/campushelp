import { CampusRenderer, type Frame, type Setup } from './renderer'

let renderer: CampusRenderer
const drawn = () => self.postMessage('drawn')

self.onmessage = ({ data }: MessageEvent<Setup | Frame>) => {
  if ('canvas' in data) {
    renderer = new CampusRenderer(data)
    renderer.load(data).then(() => self.postMessage('ready'))
  } else renderer.draw(data, drawn)
}
