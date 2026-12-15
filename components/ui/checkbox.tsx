import * as React from "react";
import {Check, Minus} from "lucide-react";
import {cn} from "@/lib/utils";
export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>,"type">{}
const Checkbox=React.forwardRef<HTMLInputElement,CheckboxProps>(({className,...props},ref)=><span className="relative inline-flex h-4 w-4 shrink-0"><input ref={ref} type="checkbox" className={cn("peer h-4 w-4 cursor-pointer appearance-none rounded-[4px] border border-input bg-background transition-colors checked:border-primary checked:bg-primary indeterminate:border-primary indeterminate:bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",className)} {...props}/><Check className="pointer-events-none absolute inset-0 m-auto hidden h-3 w-3 text-primary-foreground peer-checked:block peer-indeterminate:hidden"/><Minus className="pointer-events-none absolute inset-0 m-auto hidden h-3 w-3 text-primary-foreground peer-indeterminate:block"/></span>);
Checkbox.displayName="Checkbox";
export {Checkbox};
