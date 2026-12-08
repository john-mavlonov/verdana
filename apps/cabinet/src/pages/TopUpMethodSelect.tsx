import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';

import { balanceApi } from '../api/balance';
import { useCurrency } from '../hooks/useCurrency';
import { Card } from '@/components/data-display/Card';
import { staggerContainer, staggerItem } from '@/components/motion/transitions';
import PaymentMethodIcon from '@/components/PaymentMethodIcon';
import PaymentMethodImage from '@/components/PaymentMethodImage';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { WebBackButton } from '../components/WebBackButton';
import { getSafeRedirectPath } from '../utils/safeRedirect';

export default function TopUpMethodSelect() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { formatAmount, currencySymbol } = useCurrency();

  const rawAmount = searchParams.get('amount');
  const requestedRubles = rawAmount ? Number.parseFloat(rawAmount) : NaN;
  const hasRequestedAmount = Number.isFinite(requestedRubles) && requestedRubles > 0;
  const requestedKopeks = hasRequestedAmount ? Math.round(requestedRubles * 100) : 0;

  const rawReturnTo = searchParams.get('returnTo');
  const safeReturnTo = getSafeRedirectPath(rawReturnTo);
  const backTarget = rawReturnTo && safeReturnTo !== '/' ? safeReturnTo : '/balance';

  const { data: paymentMethods, isLoading } = useQuery({
    queryKey: ['payment-methods'],
    queryFn: balanceApi.getPaymentMethods,
  });

  const handleMethodClick = (methodId: string) => {
    const params = new URLSearchParams();
    const amount = searchParams.get('amount');
    const returnTo = searchParams.get('returnTo');
    if (amount) params.set('amount', amount);
    if (returnTo) params.set('returnTo', returnTo);
    const qs = params.toString();
    navigate(`/balance/top-up/${methodId}${qs ? `?${qs}` : ''}`);
  };

  return (
    <motion.div
      className="space-y-6"
      variants={staggerContainer}
      initial="initial"
      animate="animate"
    >
      <motion.div variants={staggerItem} className="flex items-center gap-3">
        <WebBackButton to={backTarget} />
        <h1 className="video-readable-heading text-2xl font-bold text-dark-50 sm:text-3xl">
          {t('balance.selectPaymentMethod')}
        </h1>
      </motion.div>

      {hasRequestedAmount && (
        <motion.div
          variants={staggerItem}
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent-500/30 bg-accent-500/10 px-4 py-3 text-sm"
        >
          <span className="text-dark-300">{t('balance.topUpResult.topUpAmount')}</span>
          <span className="font-semibold tabular-nums text-accent-400">
            {formatAmount(requestedRubles)}
            {'\u00A0'}
            {currencySymbol}
          </span>
        </motion.div>
      )}

      <motion.div variants={staggerItem}>
        <Card>
          {isLoading ? (
            <SkeletonGroup className="space-y-3">
              <Skeleton variant="card" count={3} className="h-16" />
            </SkeletonGroup>
          ) : !paymentMethods || paymentMethods.length === 0 ? (
            <div className="py-6 text-center text-sm text-dark-400">
              {t('balance.noPaymentMethods')}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {paymentMethods.map((method) => {
                const methodKey = method.id.toLowerCase().replace(/-/g, '_');
                const translatedName = t(`balance.paymentMethods.${methodKey}.name`, {
                  defaultValue: '',
                });
                const translatedDesc = t(`balance.paymentMethods.${methodKey}.description`, {
                  defaultValue: '',
                });

                return (
                  <Card
                    key={method.id}
                    interactive={method.is_available}
                    className={!method.is_available ? 'cursor-not-allowed opacity-50' : ''}
                    onClick={() => method.is_available && handleMethodClick(method.id)}
                  >
                    <div className="flex items-center gap-3">
                      {method.icon_url ? (
                        <PaymentMethodImage
                          src={method.icon_url}
                          color={method.icon_color}
                          className="h-8 w-8 flex-shrink-0"
                        />
                      ) : (
                        <PaymentMethodIcon method={methodKey} className="h-8 w-8 flex-shrink-0" />
                      )}
                      <div className="font-semibold text-dark-100">
                        {method.name || translatedName}
                      </div>
                    </div>
                    {(method.description || translatedDesc) && (
                      <div className="mt-1 text-sm text-dark-500">
                        {method.description || translatedDesc}
                      </div>
                    )}
                    <div className="mt-3 text-xs text-dark-400">
                      {formatAmount(method.min_amount_kopeks / 100, 0)} –{' '}
                      {formatAmount(method.max_amount_kopeks / 100, 0)}
                      {'\u00A0'}
                      {currencySymbol}
                    </div>
                    {hasRequestedAmount && method.min_amount_kopeks > requestedKopeks && (
                      <div className="mt-1 text-xs text-warning-400">
                        {t('balance.minAmountHint', 'Минимум {{min}}', {
                          min: `${formatAmount(method.min_amount_kopeks / 100, 0)}\u00A0${currencySymbol}`,
                        })}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </Card>
      </motion.div>
    </motion.div>
  );
}
