import { useEffect, useState } from 'react'
import { usePreferences } from '../preferences'
import { Gamepad2 } from 'lucide-react'
import { CroppedImage, type CropValues } from './ImageCropDialog'
import { CollectionFoil } from './CollectionFoil'

type Props = {
  name: string; originalName: string; publisher: string; status: string
  score: number | null; playtimeHours: number | null; completionDate: string | null
  cover: string; background: string; crop: CropValues
}

export function GalgameArtbook({ name, originalName, publisher, status, score, playtimeHours, completionDate, cover, background, crop }: Props) {
  const { ambientEffects } = usePreferences()
  const [tint, setTint] = useState('')
  const source = cover || background
  useEffect(() => {
    setTint('')
    if (!source || !ambientEffects.enabled || !ambientEffects.tint) return
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      const sample = document.createElement('canvas')
      sample.width = sample.height = 1
      const context = sample.getContext('2d')
      if (!context) return
      context.drawImage(image, 0, 0, 1, 1)
      const [r, g, b] = context.getImageData(0, 0, 1, 1).data
      setTint('rgba(' + [r, g, b, 0.46].join(',') + ')')
    }
    image.src = source
    return () => { image.onload = null }
  }, [source, ambientEffects.enabled, ambientEffects.tint])
  return <section className="galgame-artbook" style={tint ? { boxShadow: '0 16px 48px ' + tint } : undefined} aria-label="作品画册">
    <div className={`artbook-visual ${!cover && !background ? 'is-empty' : ''}`}>
      {background ? <img src={background} alt={`${name}背景`} /> : cover ? <CroppedImage src={cover} value={crop} alt={`${name}封面`} /> : <div className="artbook-empty-art"><Gamepad2 size={48} /><span>{name}</span><small>编辑档案可添加作品封面</small></div>}
      <div className="artbook-copy">
        <div className="artbook-title"><h1>{name}</h1>{originalName && originalName.trim().toLocaleLowerCase() !== name.trim().toLocaleLowerCase() && <p className="artbook-original">{originalName}</p>}<p className="artbook-publisher">{[publisher, status].filter(Boolean).join('　·　')}</p></div>
        {score !== null && <CollectionFoil className="artbook-rating"><span>个人评分</span><strong>{score.toFixed(1)}</strong></CollectionFoil>}
      </div>
    </div>
    <div className="artbook-meta" aria-label="档案摘要">
      {completionDate && <span>通关日期<strong>{completionDate}</strong></span>}
      {playtimeHours !== null && <span>游玩时长<strong>{playtimeHours} 小时</strong></span>}
      {!completionDate && playtimeHours === null && <span>档案仍在书写中</span>}
    </div>
  </section>
}
