package main

import (
	"embed"
	"os"
	"path/filepath"
	"runtime"

	"log"

	"github.com/makdoom/nexus/internal/pty"
	"github.com/makdoom/nexus/internal/session"
	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed all:frontend/dist
var assets embed.FS

// windowEmitter bridges session events onto the Wails window's event
// stream.
type windowEmitter struct {
	window *application.WebviewWindow
}

func (e windowEmitter) EmitEvent(name string, payload any) {
	e.window.EmitEvent(name, payload)
}

func main() {

	app := application.New(application.Options{
		Name:        "Nexus",
		Description: "A macos terminal & SSH manager",
		Services: []application.Service{
			application.NewService(&GreetService{}),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	menu := app.NewMenu()
	if runtime.GOOS == "darwin" {
		menu.AddRole(application.AppMenu)
	} else {
		menu.AddRole(application.FileMenu)
	}
	menu.AddRole(application.EditMenu)
	menu.AddRole(application.WindowMenu)
	menu.AddRole(application.HelpMenu)
	app.Menu.Set(menu)

	window := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:     "Nexus",
		Width:     1080,
		Height:    700,
		MinWidth:  800,
		MinHeight: 500,
		Mac: application.MacWindow{
			InvisibleTitleBarHeight: 50,
			Backdrop:                application.MacBackdropTranslucent,
			TitleBar:                application.MacTitleBarHiddenInset,
		},
		BackgroundColour: application.NewRGB(6, 7, 15),
		URL:              "/",
		EnableFileDrop:   true,
	})

	dataDir, err := os.UserConfigDir()
	if err != nil {
		log.Fatal(err)
	}
	appData := filepath.Join(dataDir, "nexus")

	ptys, err := pty.New()
	if err != nil {
		log.Fatal(err)
	}

	mgr := session.NewManager(ptys, windowEmitter{window: window}, appData)
	app.RegisterService(application.NewService(mgr))

	window.OpenDevTools()
	window.Center()
	window.Show()

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
