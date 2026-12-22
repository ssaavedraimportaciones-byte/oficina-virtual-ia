import Link from 'next/link'
import { getBusiness, listConversations } from '@/lib/store'
import { countUnattendedHandoffs } from '@/lib/pipelineRecovery'
import NewConversationButton from './NewConversationButton'
import ConversationList from './ConversationList'
import SetupNext from './SetupNext'

export const dynamic = 'force-dynamic'

export default async function ConversacionesPage({
  params,
}: {
  params: Promise<{ businessId: string }>
}) {
  const { businessId } = await params
  const business = await getBusiness(businessId)
  const [conversations, unattended] = await Promise.all([
    listConversations(businessId),
    countUnattendedHandoffs(businessId),
  ])

  return (
    <div className="px-4 py-8 sm:px-8 sm:py-10">
      <SetupNext businessId={businessId} />
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Conversaciones</h1>
          <p className="text-sm text-gray-400">
            Agente: <span className="text-amber-400">{business?.config.agentName}</span>
          </p>
        </div>
        <NewConversationButton businessId={businessId} />
      </div>

      {unattended > 0 && (
        <p className="mb-6 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
          {unattended === 1
            ? '1 cliente derivado espera que una persona le responda.'
            : `${unattended} clientes derivados esperan que una persona les responda.`}
        </p>
      )}

      {conversations.length === 0 ? (
        <p className="text-sm text-gray-500">
          Todavía no hay conversaciones. Inicia una de prueba con el botón de arriba, o espera a
          que lleguen mensajes reales una vez conectado WhatsApp en{' '}
          <Link href={`/panel/${businessId}/conexiones`} className="text-amber-400">
            Conexiones
          </Link>
          .
        </p>
      ) : (
        <ConversationList
          businessId={businessId}
          rows={conversations.map((c) => ({
            id: c.id,
            contactName: c.contactName,
            channel: c.channel,
            status: c.status,
            agentPaused: c.agentPaused,
            lastText: c.messages[c.messages.length - 1]?.text ?? null,
          }))}
        />
      )}
    </div>
  )
}
