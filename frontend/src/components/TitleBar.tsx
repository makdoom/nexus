import { Button } from "./ui/button";
import { Columns2, Plus, Rows2, Search } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import Tab from "./Tab";

const TitleBar = () => {
  return (
    <div className="h-13 border-b flex items-center pl-22 pt-1 w-full pr-4">
      {/* Tabs list */}
      <div className="flex flex-1 items-center gap-x-1">
        <Tab name="root/nexus/project" active={true} />
        <Tab name="/user/makdoom/nexus" active={false} />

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
          <TooltipTrigger>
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
