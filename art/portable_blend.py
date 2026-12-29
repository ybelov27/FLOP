"""Keep editable Blender projects portable between checkouts."""

import os
from pathlib import Path

import bpy


def store_path(item, field, value):
    # Blender writes some fixed-size path buffers including the unused bytes
    # after the terminator. Overwrite the original path before shortening it.
    fill = b'/' if isinstance(value, bytes) else '/'
    setattr(item, field, fill * 1023)
    setattr(item, field, value)


def save_project(path):
    path = Path(path)
    for image in bpy.data.images:
        if not image.filepath:
            continue
        # Set unpack paths beside the project. Leave shared PBR maps
        # in the public tree, addressed relative to the Blender file.
        name = image.filepath
        if image.packed_file:
            name = f'//{path.stem}_textures/{Path(name).name}'
        elif not name.startswith('//'):
            name = '//' + Path(os.path.relpath(name, path.parent)).as_posix()
        store_path(image, 'filepath_raw', name)
        for part in image.packed_files:
            store_path(part, 'filepath', name)

    # Blender retains weak references to the sources of the appended salmon
    # and cover textures, even though all of the data is now local.
    for group in (bpy.data.meshes, bpy.data.images, bpy.data.materials, bpy.data.objects):
        for block in group:
            source = block.library_weak_reference
            if source:
                store_path(source, 'filepath', '//' + Path(source.filepath).name)

    # The Shading workspace also remembers the builder's home directory.
    for screen in bpy.data.screens:
        for area in screen.areas:
            for space in area.spaces:
                if space.type == 'FILE_BROWSER' and space.params:
                    store_path(space.params, 'directory', b'//')

    render = bpy.context.scene.render
    target = render.filepath if render.filepath.startswith('//') else f'//../.cache/previews/{path.stem}.png'
    store_path(render, 'filepath', target)
    bpy.ops.wm.save_as_mainfile(filepath=str(path), relative_remap=False, compress=True)
