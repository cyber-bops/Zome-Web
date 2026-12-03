import { checklist, me, pinState, purse } from '@/server/api'
import { BankCard } from '../link'
import { AccountActions } from './controls'
import { DeleteAccount } from './delete'
import { Security } from './security'
import { Steps } from './steps'
import { ProfilePhoto } from './photo'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'You · Zome' }

export default async function ProfilePage() {
  const [who, list, p, pin] = await Promise.all([me(), checklist(), purse(), pinState()])
  const name = who?.full_name?.trim() || who?.nickname?.trim() || ''
  const initials = (name || who?.email || 'Z').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()
  return (
    <div className="view">
      <div>
        <p className="lbl">You</p>
        <h1 className="page-h">{name || 'Your account'}</h1>
        <p className="page-s mono">{who?.email}</p>
        <section className="sheet-paper">
          <h2>Profile photo</h2>
          <ProfilePhoto initials={initials} photoUrl={who?.photo_url} />
        </section>
        <section className="sheet-paper">
          <h2>Signing in</h2>
          <AccountActions />
        </section>
        <Security pin={pin} />
        <section className="sheet-paper">
          <h2>Your account</h2>
          <DeleteAccount />
        </section>
      </div>
      <div>
        {list && <Steps list={list} />}
        <BankCard purse={p} />
      </div>
    </div>
  )
}
