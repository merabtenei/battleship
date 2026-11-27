import { t } from '../i18n';
import { StatusScreen } from '../components/StatusScreen';

export function NotFoundPage() {
  return <StatusScreen icon="🧭" title={t.notFound.pageTitle} />;
}
