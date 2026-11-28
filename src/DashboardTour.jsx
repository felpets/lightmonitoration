import { useLayoutEffect, useRef, useState } from 'react'
import './DashboardTour.css'

const steps = [
  {
    page: 'visao-geral', target: 'indicadores', title: 'Acompanhe os postes',
    text: 'Veja quantos postes estão em operação e quantos têm uma falha registrada ou um chamado em aberto.',
  },
  {
    page: 'visao-geral', target: 'mapa', title: 'Localize um poste no mapa',
    text: 'Selecione um marcador para identificar o poste e a rua onde ele está cadastrado em Francisco Morato.',
  },
  {
    page: 'postes', target: 'busca', title: 'Encontre o equipamento',
    text: 'Busque por rua ou número e filtre pelo estado. Ao digitar o número exato, o mapa aproxima o poste.',
  },
  {
    page: 'chamados', target: 'chamados', title: 'Gerencie a manutenção',
    text: 'Acompanhe os chamados abertos e o histórico de resolvidos. A conclusão de um chamado é feita nesta página.',
  },
  {
    page: 'relatorios', target: 'relatorios', title: 'Consulte e exporte as leituras',
    text: 'Escolha as datas e o estado das leituras. A consulta exibe um gráfico por poste e permite baixar os resultados em Excel.',
  },
  {
    page: 'configuracoes', target: 'preferencias', title: 'Ajuste os alertas',
    text: 'Escolha se os alertas de falha aparecem na visão geral. Você pode abrir este tour novamente pelo cabeçalho.',
  },
]

export default function DashboardTour({ page, onNavigate, onClose }) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  const spotlight = useRef(null)
  const card = useRef(null)
  const heading = useRef(null)
  const last = index === steps.length - 1

  useLayoutEffect(() => {
    const panel = card.current
    const frame = spotlight.current
    const target = page === step.page ? document.querySelector(`[data-tour="${step.target}"]`) : null

    function positionSpotlight() {
      frame.hidden = !target
      if (!target) return
      const rect = target.getBoundingClientRect()
      const left = Math.max(4, rect.left - 7)
      const top = Math.max(4, rect.top - 7)
      const right = Math.min(window.innerWidth - 4, rect.right + 7)
      const bottom = Math.min(window.innerHeight - 4, rect.bottom + 7)
      frame.hidden = right <= left || bottom <= top
      Object.assign(frame.style, {
        left: left + 'px', top: top + 'px',
        width: right - left + 'px', height: bottom - top + 'px',
      })
      const roomBelow = window.innerHeight - bottom
      panel.classList.toggle('tour-card-top', roomBelow < panel.offsetHeight + 25 && top > roomBelow)
    }

    target?.scrollIntoView({ block: 'center', behavior: 'instant' })
    heading.current.focus({ preventScroll: true })
    positionSpotlight()
    const resize = new ResizeObserver(positionSpotlight)
    if (target) resize.observe(target)
    resize.observe(panel)
    window.addEventListener('scroll', positionSpotlight, { passive: true })
    window.addEventListener('resize', positionSpotlight)
    return () => {
      resize.disconnect()
      window.removeEventListener('scroll', positionSpotlight)
      window.removeEventListener('resize', positionSpotlight)
    }
  }, [index, page, step])

  function move(next) {
    setIndex(next)
    onNavigate(steps[next].page)
  }

  function handleKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'Tab') {
      const buttons = [...card.current.querySelectorAll('button:not(:disabled)')]
      const first = buttons[0]
      const final = buttons.at(-1)
      if (event.shiftKey && (document.activeElement === first || document.activeElement === heading.current)) {
        event.preventDefault()
        final.focus()
      } else if (!event.shiftKey && document.activeElement === final) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  return (
    <div className="tour-layer" role="dialog" aria-modal="true" aria-labelledby="tour-title"
      aria-describedby="tour-description" onKeyDown={handleKey}>
      <div ref={spotlight} className="tour-spotlight" aria-hidden="true" />
      <section ref={card} className="tour-card">
        <div className="tour-card-head">
          <span>Tour guiado</span>
          <span aria-live="polite">Etapa {index + 1} de {steps.length}</span>
        </div>
        <progress aria-label="Progresso do tour" max={steps.length} value={index + 1} />
        <h2 ref={heading} id="tour-title" tabIndex={-1}>{step.title}</h2>
        <p id="tour-description">{step.text}</p>
        <div className="tour-actions">
          <button type="button" className="button tour-exit" onClick={onClose}>Sair do tour</button>
          <div>
            <button type="button" className="button secondary" onClick={() => move(index - 1)} disabled={index === 0}>Voltar</button>
            <button type="button" className="button primary" onClick={() => last ? onClose() : move(index + 1)}>
              {last ? 'Concluir tour' : 'Próximo'}
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
