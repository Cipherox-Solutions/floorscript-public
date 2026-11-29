# The house in the "House and warehouse" template: the craftsman layout in brick, without its porch.
# Compose it, then paste its presets and `building "Home"` block into that template.
import copy
import importlib.util
import os

spec_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'craftsman.py')
spec = importlib.util.spec_from_file_location('craftsman', spec_path)
craftsman = importlib.util.module_from_spec(spec)
spec.loader.exec_module(craftsman)

SPEC = copy.deepcopy(craftsman.SPEC)
SPEC['comment'] = ['The house of a house-and-warehouse plot.']
SPEC['plot'] = (120, 110)
SPEC['setback'] = '10ft 8ft'
SPEC['boundary'] = []
SPEC['bedpaint'] = 'greige'
building = SPEC['building']
building['name'] = 'Home'
building['at'] = (8, 62)
building['cladding'] = 'brick'
building['roof'] = 'gable pitch 7/12 material clay'
ground = building['floors'][0]
ground['cladding'] = 'brick'
ground['rooms'] = [room for room in ground['rooms'] if room[0] != 'Porch']
SPEC['site'] = []
