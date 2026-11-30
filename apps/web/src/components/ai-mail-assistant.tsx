import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, ArrowUp, Grip, LoaderCircle, Mail, Settings, Sparkles, Square } from "lucide-react"
import { api, type AIMailInput, type AIMailResult, type MailMessage } from "@/lib/api"
import { useMe } from "@/hooks/use-me"
import { hasPermission } from "@/lib/permissions"
import { translateUiText, useLanguage } from "@/lib/language"
import { AISettingsControls } from "@/components/ai-settings-card"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"

const actionLabels: Record<AIMailInput["action"], string> = {
  ask: "询问这封邮件", summary: "AI 总结", reply: "AI 回复", compose: "AI 写邮件",
}

type AIAction = AIMailInput["action"]

type MailAssistantProps = {
  action: AIMailInput["action"]
  message?: MailMessage
  draftText?: string
  onApply?: (text: string) => void
}

function useAIStatus(allowed: boolean) {
  return useQuery({ queryKey: ["ai-status"], queryFn: api.aiStatus, enabled: allowed, staleTime: 30_000 })
}

export function AIMailAssistant(props: MailAssistantProps) {
  const user = useMe().data?.user
  const allowed = hasPermission(user, "mail.access") &&
    (!props.message || hasPermission(user, "mail.messages.read")) &&
    ((props.action !== "compose" && props.action !== "reply") || hasPermission(user, "mail.messages.send"))
  const status = useAIStatus(allowed)
  const [open, setOpen] = React.useState(false)
  if (!allowed || !status.data?.enabled) return null
  const title = actionLabels[props.action]
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button type="button" variant="outline" size="sm"><Sparkles className="size-4" />{title}</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} className="flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl flex-col overflow-hidden">
      <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
      {open && <MailAssistantForm {...props} onClose={() => setOpen(false)} />}
    </DialogContent>
  </Dialog>
}

export function CFCloudMailAssistant({ message, canAccess, canRead, canCompose, canReply, onCompose, onReply }: {
  message?: MailMessage
  canAccess: boolean
  canRead: boolean
  canCompose: boolean
  canReply: boolean
  onCompose: (text: string) => void
  onReply: (message: MailMessage, text: string) => void
}) {
  const user = useMe().data?.user
  const canViewSettings = hasPermission(user, "admin.settings.view")
  const canUpdateSettings = hasPermission(user, "admin.settings.update")
  const canUse = canAccess && (canRead || canCompose)
  const status = useAIStatus(canUse)
  const enabled = canUse && status.data?.enabled === true
  const [screen, setScreen] = React.useState<"assistant" | "settings" | null>(null)
  const [action, setAction] = React.useState<AIAction>("ask")
  const returnFocus = React.useRef<HTMLButtonElement>(null)
  const handingOffToComposer = React.useRef(false)
  const extensionTrigger = React.useRef<HTMLButtonElement>(null)
  const assistantTrigger = React.useRef<HTMLButtonElement>(null)
  const panel = React.useRef<HTMLDivElement>(null)
  const heading = React.useRef<HTMLHeadingElement>(null)
  const hintID = React.useId()
  const actions: AIAction[] = message ? ["ask", "summary"] : []
  if (message && canReply) actions.push("reply")
  if (canCompose) actions.push("compose")
  const active = actions.includes(action) ? action : actions[0]
  const settingsOpen = screen === "settings" && canViewSettings
  const statusLabel = status.isError ? "AI 状态加载失败" : canUse && status.isPending ? "正在加载…" : enabled ? "已启用" : "未启用"
  const open = screen !== null && (canUse || canViewSettings)

  React.useEffect(() => {
    const viewport = window.visualViewport
    const element = panel.current
    if (!open || !viewport || !element) return
    function resize() {
      if (!viewport || !element) return
      if (viewport.scale === 1 && viewport.height < window.innerHeight) {
        element.style.setProperty("--cf-ai-height", `${viewport.height}px`)
        element.style.setProperty("--cf-ai-top", `${viewport.offsetTop}px`)
      } else {
        element.style.removeProperty("--cf-ai-height")
        element.style.removeProperty("--cf-ai-top")
      }
    }
    resize()
    viewport.addEventListener("resize", resize)
    viewport.addEventListener("scroll", resize)
    return () => {
      viewport.removeEventListener("resize", resize)
      viewport.removeEventListener("scroll", resize)
    }
  }, [open])
  React.useEffect(() => { if (open) heading.current?.focus() }, [open, settingsOpen])

  if (!canUse && !canViewSettings) return null

  function show(next: "assistant" | "settings", trigger: HTMLButtonElement | null) {
    returnFocus.current = trigger
    handingOffToComposer.current = false
    setAction(message ? "ask" : "compose")
    setScreen(next)
  }
  function apply(text: string) {
    handingOffToComposer.current = true
    if (active === "compose") onCompose(text)
    if (active === "reply" && message) onReply(message, text)
    setScreen(null)
  }

  return <>
    {enabled && <Button ref={assistantTrigger} variant="ghost" size="icon" className="cf-ai-trigger" aria-label="AI 邮件助手" title="AI 邮件助手" aria-haspopup="dialog" onClick={() => show("assistant", assistantTrigger.current)}><Sparkles /></Button>}
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button ref={extensionTrigger} variant="ghost" size="icon" aria-label="扩展" title="扩展"><Grip /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="cf-extensions-menu" onCloseAutoFocus={(event) => { if (open) event.preventDefault() }}>
        <DropdownMenuLabel>扩展</DropdownMenuLabel>
        {canUse && <DropdownMenuItem className="cf-extension" onSelect={() => show(!enabled && canViewSettings ? "settings" : "assistant", extensionTrigger.current)} aria-haspopup="dialog">
          <span className="cf-ai-mark"><Sparkles /></span><span>AI 邮件助手</span>
          <span className="cf-ai-status" data-enabled={enabled}>{statusLabel}</span>
        </DropdownMenuItem>}
        {canViewSettings && <DropdownMenuItem className="cf-extension-settings" onSelect={() => show("settings", extensionTrigger.current)} aria-haspopup="dialog"><Settings />AI 助手设置</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
    <Sheet open={open} onOpenChange={(value) => { if (!value) setScreen(null) }}>
      <SheetContent ref={panel} aria-describedby={hintID} className="cf-ai-panel" overlayClassName="cf-ai-overlay" onOpenAutoFocus={(event) => {
        event.preventDefault()
        heading.current?.focus()
      }} onCloseAutoFocus={(event) => {
        event.preventDefault()
        if (!handingOffToComposer.current) (returnFocus.current?.isConnected ? returnFocus.current : extensionTrigger.current)?.focus()
      }}>
        <header className="cf-ai-header">
          {settingsOpen && enabled && <Button type="button" variant="ghost" size="icon" aria-label="返回 AI 助手" title="返回 AI 助手" onClick={() => setScreen("assistant")}><ArrowLeft /></Button>}
          <span className="cf-ai-mark" aria-hidden="true">{settingsOpen ? <Settings /> : <Sparkles />}</span>
          <div className="min-w-0 flex-1">
            <SheetTitle ref={heading} tabIndex={-1} className="cf-ai-heading">{settingsOpen ? "AI 助手设置" : "AI 邮件助手"}</SheetTitle>
            <p id={hintID} className="cf-ai-hint">{settingsOpen ? "管理站点使用的服务商、密钥和模型。" : "总结、提问或起草邮件。"}</p>
          </div>
          {!settingsOpen && canViewSettings && <Button type="button" variant="ghost" size="icon" aria-label="AI 助手设置" title="AI 助手设置" onClick={() => setScreen("settings")}><Settings /></Button>}
        </header>
        {open && (settingsOpen ? <AISettingsControls canUpdate={canUpdateSettings} /> : !enabled || !active ? (
          <div className="cf-ai-empty">
            <span className="cf-ai-mark" aria-hidden="true"><Sparkles /></span>
            <h3>{enabled ? "打开一封邮件后使用 AI 助手。" : statusLabel}</h3>
            {!enabled && !status.isPending && (status.isError
              ? <Button type="button" variant="outline" onClick={() => status.refetch()}>重新加载</Button>
              : <p>AI 服务由站点管理员配置。</p>)}
          </div>
        ) : <>
          {message && active !== "compose" && <div className="cf-ai-source"><Mail aria-hidden="true" /><span data-imyemail-i18n-ignore={message.subject ? "" : undefined}>{message.subject || "无主题"}</span></div>}
          {actions.length > 1 && <div className="cf-ai-actions" role="group" aria-label="AI 操作">
            {actions.map((item) => <Button type="button" variant="ghost" size="sm" aria-pressed={item === active} key={item} onClick={() => setAction(item)}>{panelActionLabels[item]}</Button>)}
          </div>}
          <CFCloudAIConversation key={JSON.stringify([active, message?.externalAccountId, message?.id])} action={active} message={active === "compose" ? undefined : message} onApply={active === "compose" || active === "reply" ? apply : undefined} />
        </>)}
      </SheetContent>
    </Sheet>
  </>
}

const panelActionLabels: Record<AIAction, string> = { ask: "提问", summary: "总结", reply: "拟写回复", compose: "写新邮件" }
const prompts: Record<AIAction, string[]> = {
  ask: ["这封邮件的重点是什么？", "有哪些截止时间？", "我需要回复什么？"],
  summary: [],
  reply: ["礼貌确认收到", "请对方补充信息"],
  compose: [],
}

type ConversationTurn = { instruction: string; answer: AIMailResult }

function CFCloudAIConversation({ action, message, onApply }: MailAssistantProps) {
  const [instruction, setInstruction] = React.useState("")
  const [submitted, setSubmitted] = React.useState("")
  const [turns, setTurns] = React.useState<ConversationTurn[]>([])
  const { pending, error, generate, cancel, language } = useMailGeneration({ action, message })
  const log = React.useRef<HTMLDivElement>(null)
  const input = React.useRef<HTMLTextAreaElement>(null)
  const instructionID = React.useId()
  const draftID = React.useId()
  const draftMode = !!onApply
  const last = turns[turns.length - 1]
  const needsInstruction = action === "ask" || action === "compose"
  const canGenerate = !pending && (!needsInstruction || !!instruction.trim())
  const showWelcome = turns.length === 0 && !pending && !error

  React.useEffect(() => { setTurns([]); setSubmitted("") }, [language])
  React.useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [turns, pending, error])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canGenerate) return
    const question = instruction.trim()
    setSubmitted(question)
    const answer = await generate(question)
    if (!answer) return
    setTurns((previous) => draftMode ? [{ instruction: question, answer }] : [...previous, { instruction: question, answer }])
    if (action === "ask") setInstruction("")
  }
  function submitFromKeyboard(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    event.currentTarget.form?.requestSubmit()
  }

  return <form className="cf-ai-conversation" onSubmit={submit}>
    <div ref={log} className="cf-ai-log" role="log" aria-label="AI 对话">
      {showWelcome && <div className="cf-ai-empty">
        <span className="cf-ai-mark" aria-hidden="true"><Sparkles /></span>
        <h3>{action === "ask" ? "你想了解哪些信息？" : actionLabels[action]}</h3>
        {action === "summary" && <p>提取邮件要点、截止时间和待办事项。</p>}
        {action === "reply" && <p>按你的要求拟一封可编辑的回复。</p>}
        {action === "compose" && <p>描述邮件的目的、语气和要点。</p>}
        {prompts[action].length > 0 && <div className="cf-ai-prompts">
          {prompts[action].map((prompt) => <Button type="button" variant="outline" key={prompt} onClick={() => { setInstruction(translateUiText(prompt, language)); input.current?.focus() }}>{prompt}</Button>)}
        </div>}
      </div>}
      {turns.map(({ instruction: question, answer }, index) => <div className="cf-ai-turn" key={index}>
        {question && <div className="cf-ai-question" data-imyemail-i18n-ignore>{question}</div>}
        <div className="cf-ai-answer">
          <span className="cf-ai-mark" aria-hidden="true"><Sparkles /></span>
          <div className="cf-ai-answer-content">
            {answer.truncated && <p className="cf-ai-hint">邮件过长，仅处理了前 20000 字。</p>}
            {draftMode ? <>
              <Label htmlFor={draftID}>生成结果</Label>
              <Textarea id={draftID} className="cf-ai-draft" value={answer.text} disabled={pending} data-imyemail-i18n-ignore onChange={(event) => setTurns([{ instruction: question, answer: { ...answer, text: event.target.value } }])} />
            </> : <p className="cf-ai-answer-text" data-imyemail-i18n-ignore>{answer.text}</p>}
          </div>
        </div>
      </div>)}
      {pending && <div className="cf-ai-turn">
        {submitted && <div className="cf-ai-question" data-imyemail-i18n-ignore>{submitted}</div>}
        <p role="status" className="cf-ai-working"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />AI 生成中…</p>
      </div>}
      {error && <p role="alert" className="cf-ai-error">{error}</p>}
    </div>
    <footer className="cf-ai-footer">
      {last && onApply && <Button type="button" variant="outline" className="cf-ai-apply" disabled={pending || !last.answer.text.trim()} onClick={() => onApply(last.answer.text)}>{action === "reply" ? "采用并打开回复" : "采用并打开写信"}</Button>}
      {action === "summary" ? <div className="cf-ai-summary-controls">
        {pending && <Button type="button" variant="outline" onClick={cancel}>取消生成</Button>}
        <Button type="submit" disabled={!canGenerate}><Sparkles />{last ? "重新生成" : "生成总结"}</Button>
      </div> : <div className="cf-ai-composer">
        <Label htmlFor={instructionID} className="sr-only">{action === "ask" ? "你的问题" : "写作要求"}</Label>
        <Textarea id={instructionID} ref={input} rows={1} maxLength={2000} value={instruction} readOnly={pending} onChange={(event) => setInstruction(event.target.value)} onKeyDown={submitFromKeyboard} placeholder={action === "ask" ? "询问当前邮件…" : "描述你想写的内容…"} />
        {pending ? <Button type="button" size="icon" variant="outline" title="取消生成" aria-label="取消生成" onClick={cancel}><Square /></Button> : <Button type="submit" size="icon" title="生成" aria-label="生成" disabled={!canGenerate}><ArrowUp /></Button>}
      </div>}
      <p className="cf-ai-hint">{message ? "生成时，当前邮件的主题和正文会发给站点配置的 AI 服务商。" : "生成时，写作要求会发给站点配置的 AI 服务商。"}</p>
    </footer>
  </form>
}

function useMailGeneration({ action, message, draftText = "" }: MailAssistantProps) {
  const [language] = useLanguage()
  const [error, setError] = React.useState("")
  const [pending, setPending] = React.useState(false)
  const controller = React.useRef<AbortController | undefined>(undefined)
  React.useEffect(() => {
    setPending(false)
    setError("")
    return () => { controller.current?.abort() }
  }, [language])
  function cancel() {
    controller.current?.abort()
    controller.current = undefined
    setPending(false)
  }
  async function generate(instruction: string) {
    if (controller.current) return
    const current = new AbortController()
    controller.current = current
    setPending(true)
    setError("")
    try {
      const output = await api.aiMail({ action, instruction, language, ...(action === "compose" ? { text: draftText } : {}) }, current.signal, message)
      if (!current.signal.aborted) return output
    } catch (cause) {
      if (!current.signal.aborted) setError(cause instanceof Error ? cause.message : "AI 生成失败")
    } finally {
      if (controller.current === current) {
        controller.current = undefined
        if (!current.signal.aborted) setPending(false)
      }
    }
  }
  return { error, pending, generate, cancel, language }
}

function MailAssistantForm({ action, message, draftText = "", onApply, onClose, composeLabel = "追加到正文" }: MailAssistantProps & { onClose: () => void; composeLabel?: string }) {
  const [instruction, setInstruction] = React.useState("")
  const [result, setResult] = React.useState<AIMailResult>()
  const { error, pending, generate, cancel, language } = useMailGeneration({ action, message, draftText })
  const instructionID = React.useId()
  const resultID = React.useId()
  const needsInstruction = action === "ask" || action === "compose"
  const draftTooLong = action === "compose" && Array.from(draftText).length > 20000
  const canGenerate = !pending && !draftTooLong && (!needsInstruction || !!instruction.trim())
  React.useEffect(() => { setResult(undefined) }, [language])
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    event.stopPropagation()
    if (!canGenerate) return
    setResult(undefined)
    const output = await generate(instruction)
    if (output) setResult(output)
  }
  return <form className="flex min-h-0 flex-1 flex-col gap-4" onSubmit={submit}>
    <div className="min-h-0 space-y-4 overflow-y-auto">
      <p className="text-sm text-muted-foreground">点击生成会将写作要求和当前正文（阅读时含主题）发送给管理员配置的第三方 AI；不发送附件或收件人列表。</p>
      <p className="text-sm text-muted-foreground">AI 内容可能有误，请核对后再使用。邮件不会自动发送。</p>
      {action !== "summary" && <div className="space-y-2">
        <Label htmlFor={instructionID}>{action === "ask" ? "你的问题" : "写作要求"}</Label>
        <Textarea id={instructionID} value={instruction} disabled={pending} maxLength={2000} onChange={(event) => { setInstruction(event.target.value); setResult(undefined) }} placeholder={action === "ask" ? "例如：邮件要求我什么时候回复？" : "说明目的、语气和需要包含的要点"} className="min-h-24" />
      </div>}
      {draftTooLong && <p role="alert" className="text-sm text-destructive">正文超过 20000 字，请缩短后重试。</p>}
      {pending && <p role="status">AI 生成中…</p>}
      {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
      {result && <div className="space-y-2" aria-live="polite">
        <Label htmlFor={resultID}>生成结果</Label>
        {result.truncated && <p className="text-sm text-muted-foreground">邮件过长，仅处理了前 20000 字。</p>}
        <Textarea id={resultID} value={result.text} readOnly={!onApply} onChange={(event) => setResult({ ...result, text: event.target.value })} className="min-h-56" data-imyemail-i18n-ignore />
      </div>}
    </div>
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="outline" onClick={() => { cancel(); onClose() }}>{pending ? "取消生成" : "关闭"}</Button>
      <Button type="submit" disabled={!canGenerate}>{result ? "重新生成" : "生成"}</Button>
      {onApply && result && <Button type="button" disabled={pending || !result.text.trim()} onClick={() => { onApply(result.text); onClose() }}>{action === "reply" ? "采用并打开回复" : composeLabel}</Button>}
    </div>
  </form>
}
