import { Check, Copy, Languages, LogOut, Mail, Moon, Settings, Sun } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuPortal, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { type Language, languageOptions } from "@/lib/language"

type MailboxMenuEntry = { id: string; name: string; address: string; external?: boolean }

export function CFCloudAccountMenu({ account, mailboxes, current, loading, failed, onSelect, onCopy, onManage, darkMode, onToggleTheme, language, onLanguageChange, onSettings, onLogout }: {
  account: string
  mailboxes: MailboxMenuEntry[]
  current: string
  loading: boolean
  failed: boolean
  onSelect: (id: string) => void
  onCopy?: () => void
  onManage?: () => void
  darkMode: boolean
  onToggleTheme: () => void
  language: Language
  onLanguageChange: (language: Language) => void
  onSettings?: () => void
  onLogout: () => void
}) {
  const active = mailboxes.find((mailbox) => mailbox.id === current)
  const localGroups = new Map<string, MailboxMenuEntry[]>()
  const externalMailboxes: MailboxMenuEntry[] = []
  for (const mailbox of mailboxes) {
    if (mailbox.external) {
      externalMailboxes.push(mailbox)
    } else {
      const domain = mailbox.address.slice(mailbox.address.lastIndexOf("@") + 1)
      const items = localGroups.get(domain) || []
      items.push(mailbox)
      localGroups.set(domain, items)
    }
  }
  function mailboxOption(mailbox: MailboxMenuEntry) {
    return <DropdownMenuRadioItem className="cf-account-option" key={mailbox.id} value={mailbox.id} textValue={`${mailbox.name} ${mailbox.address}`}>
      <MailboxAvatar name={mailbox.name} address={mailbox.address} />
      <span className="cf-account-address" data-imyemail-i18n-ignore>
        <strong>{mailbox.name}</strong><span>{mailbox.address}</span>
      </span>
      {current === mailbox.id && <Check className="cf-account-check" aria-hidden="true" />}
    </DropdownMenuRadioItem>
  }

  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button type="button" variant="ghost" size="icon" className="cf-account-trigger" aria-label="切换邮箱" title={active?.address || account}>
        <MailboxAvatar name={active?.name || account} address={active?.address || account} />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="cf-account-menu" aria-label="切换邮箱">
      <DropdownMenuLabel className="cf-account-signed-in">
        <span>当前登录账号</span>
        <strong className="truncate" data-imyemail-i18n-ignore>{account}</strong>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      {loading && <DropdownMenuItem disabled>正在加载…</DropdownMenuItem>}
      {failed && <DropdownMenuItem disabled>邮箱列表加载失败</DropdownMenuItem>}
      {!loading && !failed && mailboxes.length === 0 && <DropdownMenuItem disabled>没有可用邮箱</DropdownMenuItem>}
      {mailboxes.length > 0 && <>
        <DropdownMenuRadioGroup value={current} onValueChange={onSelect}>
          {localGroups.size > 0 && <DropdownMenuRadioItem className="cf-account-option" value="all">
            <Avatar className="cf-mailbox-avatar"><AvatarFallback><Mail /></AvatarFallback></Avatar>
            <span className="cf-account-address"><strong>全部邮箱</strong></span>
            {current === "all" && <Check className="cf-account-check" aria-hidden="true" />}
          </DropdownMenuRadioItem>}
          {Array.from(localGroups, ([domain, items]) => <DropdownMenuGroup key={domain} aria-label={domain}>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="cf-account-domain" data-imyemail-i18n-ignore>{domain}</DropdownMenuLabel>
            {items.map(mailboxOption)}
          </DropdownMenuGroup>)}
          {externalMailboxes.length > 0 && <DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="cf-account-domain">外部邮箱</DropdownMenuLabel>
            {externalMailboxes.map(mailboxOption)}
          </DropdownMenuGroup>}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
      </>}
      {onCopy && <DropdownMenuItem onSelect={onCopy}><Copy />复制邮箱地址</DropdownMenuItem>}
      {onManage && <DropdownMenuItem onSelect={onManage}><Mail />邮箱管理</DropdownMenuItem>}
      {onSettings && <DropdownMenuItem onSelect={onSettings}><Settings />账户设置</DropdownMenuItem>}
      <DropdownMenuItem onSelect={onToggleTheme}>{darkMode ? <Sun /> : <Moon />}切换主题</DropdownMenuItem>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger><Languages />切换语言</DropdownMenuSubTrigger>
        <DropdownMenuPortal>
          <DropdownMenuSubContent collisionPadding={8}>
            <DropdownMenuRadioGroup value={language} onValueChange={(value) => onLanguageChange(value as Language)}>
              {languageOptions.map((item) => <DropdownMenuRadioItem value={item.value} key={item.value}>{item.label}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuPortal>
      </DropdownMenuSub>
      <DropdownMenuItem onSelect={onLogout} className="text-destructive focus:text-destructive"><LogOut />退出登录</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
}

export function MailboxAvatar({ name, address }: { name: string; address: string }) {
  const tone = Array.from(address.toLowerCase()).reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % 6, 0)
  const initial = Array.from(name.trim() || address)[0]?.toUpperCase() || "@"
  return <Avatar className="cf-mailbox-avatar" data-tone={tone} aria-hidden="true"><AvatarFallback>{initial}</AvatarFallback></Avatar>
}
