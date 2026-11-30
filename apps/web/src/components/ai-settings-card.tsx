import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2, ChevronDown, FlaskConical, ShieldCheck, SlidersHorizontal } from "lucide-react"
import { api, type AISettings, type AIProtocol } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { aiProviders, aiProtocols, aiSettingsError } from "@/lib/ai-providers"

export function AISettingsCard({ canUpdate }: { canUpdate: boolean }) {
  return <Card className="ai-settings-card max-w-3xl">
    <CardHeader><CardTitle>AI 助手设置</CardTitle></CardHeader>
    <CardContent><AISettingsControls canUpdate={canUpdate} /></CardContent>
  </Card>
}

export function AISettingsControls({ canUpdate }: { canUpdate: boolean }) {
  const settings = useQuery({ queryKey: ["admin", "ai-settings"], queryFn: api.aiSettings })
  const [saved, setSaved] = React.useState(false)
  if (settings.isPending) return <p className="ai-settings-state px-5 py-4 text-sm text-muted-foreground" role="status">正在加载…</p>
  if (settings.isError) return <div className="ai-settings-state space-y-3 px-5 py-4 text-sm" role="alert">
    <p>AI 配置加载失败</p><Button type="button" variant="outline" onClick={() => settings.refetch()}>重新加载</Button>
  </div>
  return <AISettingsFields key={JSON.stringify(settings.data)} settings={settings.data} canUpdate={canUpdate} saved={saved} onSavedChange={setSaved} />
}

function AISettingsFields({ settings, canUpdate, saved, onSavedChange }: { settings: AISettings; canUpdate: boolean; saved: boolean; onSavedChange: (value: boolean) => void }) {
  const qc = useQueryClient()
  const id = React.useId()
  const [protocol, setProtocol] = React.useState<AIProtocol>(settings.protocol || "openai-chat")
  const [enabled, setEnabled] = React.useState(settings.enabled)
  const [baseUrl, setBaseUrl] = React.useState(settings.baseUrl)
  const [model, setModel] = React.useState(settings.model)
  const [apiKey, setApiKey] = React.useState("")
  const [clearApiKey, setClearApiKey] = React.useState(false)
  const [provider, setProvider] = React.useState(() => aiProviders.find((item) => item.baseUrl === settings.baseUrl && item.protocol === settings.protocol)?.id || "custom")
  const [advanced, setAdvanced] = React.useState(false)
  const sameEndpoint = baseUrl.trim().replace(/\/+$/, "") === settings.baseUrl && protocol === settings.protocol
  const keyRequired = !clearApiKey && settings.apiKeySet && !sameEndpoint && !apiKey.trim()
  const credentialReady = !clearApiKey && (!!apiKey.trim() || (settings.apiKeySet && sameEndpoint))
  const draft = { protocol, baseUrl, model, apiKey, clearApiKey }
  const test = useMutation({ mutationFn: () => api.testAISettings(draft), gcTime: 0 })
  const models = useMutation({ mutationFn: () => api.aiModels(draft), gcTime: 0 })
  const save = useMutation({
    mutationFn: () => api.updateAISettings({ enabled, ...draft }),
    gcTime: 0,
    onSuccess: (result) => {
      test.reset()
      setApiKey("")
      setClearApiKey(false)
      qc.setQueryData(["admin", "ai-settings"], result)
      void qc.invalidateQueries({ queryKey: ["ai-status"] })
      onSavedChange(true)
    },
  })
  const busy = save.isPending || test.isPending || models.isPending
  const canProbe = canUpdate && !busy && !!baseUrl.trim() && credentialReady
  const canSave = canUpdate && !busy && !keyRequired && (!enabled || (credentialReady && !!baseUrl.trim() && !!model.trim()))
  const providerPreset = aiProviders.find((item) => item.id === provider && item.baseUrl === baseUrl && item.protocol === protocol)

  function clearFeedback(providerChanged: boolean) {
    onSavedChange(false)
    test.reset()
    save.reset()
    if (providerChanged) models.reset()
  }
  function chooseProvider(value: string) {
    setProvider(value)
    const selected = aiProviders.find((item) => item.id === value)
    if (selected) {
      setProtocol(selected.protocol)
      setBaseUrl(selected.baseUrl)
      setModel("")
      setApiKey("")
      setClearApiKey(false)
      setAdvanced(false)
    }
    clearFeedback(true)
  }
  function changeEndpoint(nextProtocol: AIProtocol, nextURL: string) {
    setAdvanced(true)
    setProtocol(nextProtocol)
    setBaseUrl(nextURL)
    setProvider(aiProviders.find((item) => item.protocol === nextProtocol && item.baseUrl === nextURL)?.id || "custom")
    setApiKey("")
    clearFeedback(true)
  }

  return <div className="ai-settings-layout">
    <div className="ai-settings-scroll min-w-0">
      <fieldset disabled={!canUpdate || busy} className="grid min-w-0 gap-5">
        <div className="ai-settings-toggle flex items-center justify-between gap-4 rounded-xl border bg-muted/30 px-4 py-3">
          <div className="min-w-0">
            <Label htmlFor={`${id}-enabled`} className="font-semibold">启用 AI 邮件助手</Label>
            <p id={`${id}-scope`} className="mt-1 text-sm text-muted-foreground">站点设置，适用于有邮箱权限的用户。</p>
          </div>
          <Switch id={`${id}-enabled`} className="shrink-0" checked={enabled} aria-describedby={`${id}-scope`} onCheckedChange={(value) => { setEnabled(value); save.reset(); onSavedChange(false) }} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-provider`}>AI 服务商</Label>
          <Select value={provider} onValueChange={chooseProvider} disabled={!canUpdate || busy}>
            <SelectTrigger id={`${id}-provider`} className="min-w-0"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="custom">自定义 / 第三方服务商</SelectItem>{aiProviders.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
          </Select>
          {providerPreset && <Button type="button" variant="ghost" className="ai-settings-advanced h-auto gap-2 px-0 py-1" aria-controls={`${id}-connection`} aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}><SlidersHorizontal />连接选项<ChevronDown className={advanced ? "rotate-180" : undefined} /></Button>}
        </div>
        {(advanced || !providerPreset) && <div id={`${id}-connection`} className="ai-settings-connection grid min-w-0 gap-4 rounded-xl border p-3.5">
          <div className="space-y-2"><Label htmlFor={`${id}-protocol`}>API 协议</Label><Select value={protocol} onValueChange={(value) => changeEndpoint(value as AIProtocol, baseUrl)} disabled={!canUpdate || busy}><SelectTrigger id={`${id}-protocol`} className="min-w-0"><SelectValue /></SelectTrigger><SelectContent>{aiProtocols.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label htmlFor={`${id}-url`}>服务商 Base URL</Label><Input id={`${id}-url`} value={baseUrl} maxLength={2048} spellCheck={false} autoCapitalize="none" onChange={(event) => changeEndpoint(protocol, event.target.value)} placeholder="https://api.example.com/v1" />
            <p className="break-all text-sm text-muted-foreground"><span>协议接口路径</span> {aiProtocols.find((item) => item.id === protocol)?.suffix}</p>
            <p className="text-sm text-muted-foreground">支持公网 HTTPS 根地址、含版本路径的 Base URL 或完整接口地址。更换地址或协议时须重新填写 KEY。</p>
          </div>
        </div>}
        <div className="space-y-2">
          <Label htmlFor={`${id}-key`}>API KEY</Label>
          <Input id={`${id}-key`} type="password" autoComplete="new-password" value={apiKey} maxLength={4096} disabled={clearApiKey} placeholder={settings.apiKeySet && sameEndpoint ? "已设置，留空保留" : "输入服务商密钥"} aria-describedby={`${id}-key-info`} onChange={(event) => { setApiKey(event.target.value); clearFeedback(true) }} />
          <p id={`${id}-key-info`} className="flex items-start gap-2 text-sm text-muted-foreground"><ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span>{keyRequired ? "更换服务商地址或协议后，请重新填写 KEY" : "已保存的密钥不会显示在此处。"}</span></p>
          {settings.apiKeySet && canUpdate && <div className="flex items-center gap-2.5"><Checkbox id={`${id}-clear-key`} checked={clearApiKey} onCheckedChange={(value) => {
            setClearApiKey(value === true)
            if (value === true) { setApiKey(""); setEnabled(false) }
            clearFeedback(true)
          }} /><Label htmlFor={`${id}-clear-key`} className="font-normal">清除已保存的 KEY</Label></div>}
        </div>
        <div className="min-w-0 space-y-2">
          <Label htmlFor={`${id}-model`}>模型名称</Label>
          <div className="flex min-w-0 gap-2"><Input id={`${id}-model`} className="min-w-0" value={model} maxLength={200} placeholder="手动输入模型 ID" spellCheck={false} autoCapitalize="none" onChange={(event) => { setModel(event.target.value); clearFeedback(false) }} />
            {canUpdate && <Button type="button" variant="outline" className="shrink-0" disabled={!canProbe} onClick={() => models.mutate()}>{models.isPending ? "获取中…" : "获取模型"}</Button>}
          </div>
          {!!models.data?.models.length && <Select disabled={!canUpdate || busy} value={models.data.models.includes(model) ? model : ""} onValueChange={(value) => { setModel(value); clearFeedback(false) }}><SelectTrigger aria-label="选择已获取的模型" className="min-w-0 [&>span]:truncate"><SelectValue placeholder="选择已获取的模型" /></SelectTrigger><SelectContent className="max-w-[calc(100vw-2rem)]">{models.data.models.map((name) => <SelectItem className="break-all" key={name} value={name}>{name}</SelectItem>)}</SelectContent></Select>}
          {models.isSuccess && models.data.models.length === 0 && <p role="status" className="text-sm">未返回可用模型，请手动输入模型 ID</p>}
          {models.data?.truncated && <p role="status" className="text-sm">仅显示部分模型，未列出的模型可手动输入</p>}
          {models.isError && <p role="alert" className="break-words text-sm text-destructive">{aiSettingsError(models.error.message)}</p>}
        </div>
      </fieldset>
      {canUpdate && <p className="ai-settings-notice mt-5 rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">测试会使用当前表单配置发送示例文本。用户主动生成时，相关正文才会发给所配置的服务商。</p>}
    </div>
    {canUpdate && <div className="ai-settings-footer mt-5 flex flex-wrap items-center justify-end gap-2 border-t pt-4">
      {(test.isError || save.isError) && <p role="alert" className="w-full break-words text-sm text-destructive">{aiSettingsError((save.error || test.error)?.message || "AI 配置加载失败")}</p>}
      {(test.isSuccess || saved) && <p role="status" className="ai-settings-success mr-auto flex items-center gap-1.5 text-sm"><CheckCircle2 className="size-4" />{saved ? "AI 配置已保存" : "AI 连接测试成功"}</p>}
      <Button type="button" variant="outline" disabled={!canProbe || !model.trim()} onClick={() => { onSavedChange(false); test.mutate() }}><FlaskConical />{test.isPending ? "测试中…" : "测试 AI 连接"}</Button>
      <Button type="button" disabled={!canSave} onClick={() => { onSavedChange(false); save.mutate() }}>{save.isPending ? "保存中..." : "保存 AI 配置"}</Button>
    </div>}
  </div>
}
