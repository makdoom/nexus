import { Button } from "./ui/button";
import { Columns2, Plus, Rows2, Search } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import Tab from "./Tab";
import { useLayoutStore } from "@/layout/store";
import { useRef } from "react";
import { useSessionReconciler } from "@/hooks/useSessionReconciler";

export type TabItem = {
  id: string;
  title: string;
};

const TitleBar = () => {
  const { layout } = useLayoutStore((state) => state);

  console.log(layout);
  const abandonedRef = useRef(new Set<string>());
  useSessionReconciler({ abandoned: abandonedRef });

  const tabs: TabItem[] = layout.tabs.map((item) => ({
    id: item.id,
    title: item.title,
  }));
  const activeTab =
    layout.tabs.find((t) => t.id === layout.activeTabId) ?? layout.tabs[0];

  return (
    <div className="h-13 border-b flex items-center pl-22 pt-1 w-full pr-4">
      {/* Tabs list */}
      <div className="flex flex-1 items-center gap-x-1">
        {tabs.map((tab) => (
          <Tab
            key={tab.id}
            title={tab.title}
            isActive={tab.id === activeTab?.id}
          />
        ))}

        <Button
          variant="secondary"
          size="icon-sm"
          className="text-muted-foreground"
        >
          <Plus />
        </Button>
      </div>

      {/* Menus list */}
      <div className="flex items-center space-x-1">
        <Button
          variant="outline"
          size="icon-sm"
          className="text-muted-foreground"
        >
          <Columns2 />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          className="text-muted-foreground"
        >
          <Rows2 />
        </Button>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon-sm"
              className="text-muted-foreground"
            >
              <Search />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p>⌘ K</p>
          </TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
};

export default TitleBar;
