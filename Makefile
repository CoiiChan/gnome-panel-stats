UUID := panelstats@coiichan
SRC  := src
DIST := dist

.PHONY: all pack install uninstall clean

all: pack

# Build a distributable .shell-extension.zip from src/.
pack:
	rm -rf $(DIST)
	mkdir -p $(DIST)
	glib-compile-schemas --strict $(SRC)/schemas
	cd $(SRC) && zip -q -r ../$(DIST)/$(UUID).shell-extension.zip .
	@echo "built $(DIST)/$(UUID).shell-extension.zip"
	@unzip -l $(DIST)/$(UUID).shell-extension.zip

# Install to the current user and enable.
install:
	./install.sh

uninstall:
	-gnome-extensions uninstall $(UUID)

clean:
	rm -rf $(DIST) $(SRC)/schemas/gschemas.compiled
