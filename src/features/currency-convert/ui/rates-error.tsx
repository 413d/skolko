import { AlertCircle, RotateCw } from 'lucide-react';

import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
} from '@/shared/ui';

export const RatesError = (props: {
  errorMessage?: string;
  hasData?: boolean;
  onRetry?: () => void;
}) => {
  if (!props.errorMessage) return null;
  return (
    <Alert variant={props.hasData ? 'default' : 'destructive'} className="mb-3">
      <AlertCircle className="h-4 w-4" />
      <AlertTitle>{props.hasData ? 'Rates may be outdated' : 'Unable to load rates'}</AlertTitle>
      <AlertDescription className="gap-2">
        <span>{props.errorMessage}</span>
        {props.onRetry && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-1 cursor-pointer text-foreground"
            onClick={props.onRetry}
          >
            <RotateCw />
            Try again
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
};
