#!/bin/sh
# The spend alarm on the two buckets (sc-558): an email when the month's spend on
# what carries the soirely-store=files tag (buckets.sh), storage, requests and
# egress together, passes USD 25. Replaces the budget each run, so a changed
# recipient takes effect.
set -eu

: "${STORAGE_SPEND_ALARM_TO:?the addresses the alarm goes to, separated by spaces}"
name=soirely-file-storage

account="$(aws sts get-caller-identity --region us-east-1 --query Account --output text)"

# A tag is counted only once it is active as a cost allocation tag, and AWS offers
# it for activation up to a day after the first tagged bucket. A tag it has not seen
# yet comes back in Errors with exit 0, so the output decides, not the exit code.
errors="$(aws ce update-cost-allocation-tags-status --region us-east-1 \
  --cost-allocation-tags-status TagKey=soirely-store,Status=Active \
  --query 'length(Errors)' --output text)"
status="$(aws ce list-cost-allocation-tags --region us-east-1 --tag-keys soirely-store \
  --query 'CostAllocationTags[0].Status' --output text)"
if [ "$errors" != 0 ] || [ "$status" != Active ]; then
  echo "The soirely-store tag is not active yet ($status): run this again in a day." >&2
  exit 1
fi

subscribers=''
for address in $STORAGE_SPEND_ALARM_TO; do
  subscribers="$subscribers${subscribers:+,}{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$address\"}"
done

if aws budgets describe-budget --region us-east-1 --account-id "$account" --budget-name "$name" >/dev/null 2>&1; then
  aws budgets delete-budget --region us-east-1 --account-id "$account" --budget-name "$name"
fi
aws budgets create-budget --region us-east-1 --account-id "$account" \
  --budget '{"BudgetName":"'"$name"'","BudgetType":"COST","TimeUnit":"MONTHLY","BudgetLimit":{"Amount":"25","Unit":"USD"},"CostFilters":{"TagKeyValue":["user:soirely-store$files"]}}' \
  --notifications-with-subscribers '[{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":25,"ThresholdType":"ABSOLUTE_VALUE"},"Subscribers":['"$subscribers"']}]'

aws budgets describe-budget --region us-east-1 --account-id "$account" --budget-name "$name" --output json
aws budgets describe-subscribers-for-notification --region us-east-1 --account-id "$account" --budget-name "$name" \
  --notification NotificationType=ACTUAL,ComparisonOperator=GREATER_THAN,Threshold=25,ThresholdType=ABSOLUTE_VALUE --output json
echo "$name alarms at USD 25 a month to: $STORAGE_SPEND_ALARM_TO"
